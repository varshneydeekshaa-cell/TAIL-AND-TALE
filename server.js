try {
  require('dotenv').config();
} catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND') {
    console.warn('Failed to load .env file:', err.message);
  }
}

const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vhriezvlybptfadcbivw.supabase.co';
const SUPABASE_KEY =
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_A-kPmRISnMjnclIR2Dq_fA_j-i3eS00';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.warn('Supabase configuration missing. Set SUPABASE_URL and SUPABASE_ANON_KEY in .env for login to work.');
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false
  }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'Micro6.html'));
});

const db = new sqlite3.Database('./collabsphere.db', (err) => {
  if (err) console.error('Database error:', err.message);
  else console.log('Connected to SQLite database.');
});

// Create database tables with Faculty domains and expertise matching
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT DEFAULT 'student',
      name TEXT,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      branch TEXT,
      designation TEXT,
      bio TEXT,
      domains TEXT,
      skills TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      creator_email TEXT,
      creator_role TEXT DEFAULT 'student',
      topic TEXT NOT NULL,
      domain TEXT NOT NULL,
      team_size INTEGER NOT NULL,
      required_skills TEXT,
      members TEXT,
      mentor_name TEXT DEFAULT 'Unassigned',
      status TEXT DEFAULT 'Pending Review'
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room TEXT NOT NULL,
      sender TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
});

function parseJsonArray(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatUserProfile(row, overrides = {}) {
  const role = overrides.role || row.role || 'student';
  return {
    id: row.id,
    role,
    name: overrides.name || row.name || '',
    email: row.email,
    branch: row.branch || (role === 'faculty' ? 'Computer Science' : 'Select'),
    designation: row.designation || 'Assistant Professor',
    bio: row.bio || '',
    domains: parseJsonArray(row.domains),
    skills: parseJsonArray(row.skills)
  };
}

function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

async function ensureLocalUserProfile({ email, name, role, password = '', storePassword = false }) {
  let row = await dbGet(`SELECT * FROM users WHERE email = ?`, [email]);

  if (!row) {
    const safeRole = role || 'student';
    const safeName = name || email.split('@')[0];
    const defaultBranch = safeRole === 'faculty' ? 'Computer Science' : 'Select';
    const result = await dbRun(
      `INSERT INTO users (role, name, email, password, branch, designation, bio, domains, skills)
       VALUES (?, ?, ?, ?, ?, ?, ?, '[]', '[]')`,
      [safeRole, safeName, email, storePassword ? password : '', defaultBranch, 'Assistant Professor', '']
    );
    row = await dbGet(`SELECT * FROM users WHERE id = ?`, [result.lastID]);
  } else {
    const updates = [];
    const params = [];
    if (name && name !== row.name) {
      updates.push('name = ?');
      params.push(name);
    }
    if (role && role !== row.role) {
      updates.push('role = ?');
      params.push(role);
    }
    if (storePassword && password && !row.password) {
      updates.push('password = ?');
      params.push(password);
    }
    if (updates.length) {
      params.push(email);
      await dbRun(`UPDATE users SET ${updates.join(', ')} WHERE email = ?`, params);
      row = await dbGet(`SELECT * FROM users WHERE email = ?`, [email]);
    }
  }

  return row;
}

function isSupabaseRateLimitError(error) {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || error?.status || '').toLowerCase();
  return msg.includes('rate limit') || msg.includes('too many requests') || code === '429';
}

async function createLocalFallbackProfile({ normalizedEmail, normalizedRole, name, password }) {
  const existing = await dbGet(`SELECT * FROM users WHERE email = ?`, [normalizedEmail]);
  if (existing) {
    return { error: 'Email already registered.' };
  }
  const profileRow = await ensureLocalUserProfile({
    email: normalizedEmail,
    name,
    role: normalizedRole,
    password,
    storePassword: true
  });
  return { profileRow };
}

// ================= AUTH ROUTES =================

app.post('/api/register', async (req, res) => {
  try {
    const { role, name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'All fields are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedRole = role || 'student';

    if (normalizedRole === 'faculty' && !/(\.edu|\.ac\.in|college)/i.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Faculty must register with a valid college email (.edu or .ac.in).' });
    }

    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        data: { name, role: normalizedRole }
      }
    });

    if (error) {
      if (isSupabaseRateLimitError(error)) {
        const fallback = await createLocalFallbackProfile({
          normalizedEmail,
          normalizedRole,
          name,
          password
        });
        if (fallback.error) {
          return res.status(400).json({ error: fallback.error });
        }
        const response = formatUserProfile(fallback.profileRow, { name, role: normalizedRole });
        response.authMessage = 'Supabase email rate limit reached; account created locally so you can continue. You can sign in with this email and password now.';
        return res.json(response);
      }
      return res.status(400).json({ error: error.message || 'Registration failed.' });
    }

    const profileRow = await ensureLocalUserProfile({
      email: normalizedEmail,
      name,
      role: normalizedRole
    });

    const response = formatUserProfile(profileRow, { name, role: normalizedRole });

    if (data?.user && !data.session) {
      response.authMessage = 'Registration successful. Please confirm your email before signing in if email confirmation is enabled in Supabase.';
    }

    return res.json(response);
  } catch (err) {
    console.error('Register error:', err);
    if (isSupabaseRateLimitError(err)) {
      try {
        const { role, name, email, password } = req.body || {};
        const normalizedEmail = String(email || '').trim().toLowerCase();
        const normalizedRole = role || 'student';
        if (normalizedEmail && password && name) {
          const fallback = await createLocalFallbackProfile({
            normalizedEmail,
            normalizedRole,
            name,
            password
          });
          if (!fallback.error) {
            const response = formatUserProfile(fallback.profileRow, { name, role: normalizedRole });
            response.authMessage = 'Supabase email rate limit reached; account created locally so you can continue. You can sign in with this email and password now.';
            return res.json(response);
          }
        }
      } catch (_) {
        // fall through to generic error
      }
    }
    return res.status(500).json({ error: err.message || 'Registration failed.' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password
    });

    if (!error && data?.user) {
      const metadata = data.user.user_metadata || {};
      const profileRow = await ensureLocalUserProfile({
        email: normalizedEmail,
        name: metadata.name,
        role: metadata.role
      });

      return res.json(formatUserProfile(profileRow, {
        name: metadata.name || profileRow.name,
        role: metadata.role || profileRow.role
      }));
    }

    const localUser = await dbGet(`SELECT * FROM users WHERE email = ?`, [normalizedEmail]);
    if (localUser && localUser.password && localUser.password === password) {
      return res.json(formatUserProfile(localUser));
    }

    return res.status(401).json({ error: error?.message || 'Invalid email or password.' });
  } catch (err) {
    console.error('Login error:', err);
    try {
      const { email, password } = req.body || {};
      const normalizedEmail = String(email || '').trim().toLowerCase();
      if (normalizedEmail && password) {
        const localUser = await dbGet(`SELECT * FROM users WHERE email = ?`, [normalizedEmail]);
        if (localUser && localUser.password && localUser.password === password) {
          return res.json(formatUserProfile(localUser));
        }
      }
    } catch (_) {
      // fall through to generic error
    }
    return res.status(500).json({ error: err.message || 'Login failed.' });
  }
});

// ================= PROFILE ROUTES =================

app.post('/api/profile', (req, res) => {
  const { email, name, branch, designation, bio, domains, skills } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Please sign in or register first.' });
  }

  const sql = `
    UPDATE users 
    SET name = ?, branch = ?, designation = ?, bio = ?, domains = ?, skills = ?
    WHERE email = ?
  `;
  db.run(
    sql,
    [name, branch, designation || '', bio, JSON.stringify(domains || []), JSON.stringify(skills || []), email],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    }
  );
});

app.get('/api/users', (req, res) => {
  db.all(`SELECT id, role, name, email, branch, designation, bio, domains, skills FROM users`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const users = rows.map(u => ({
      ...u,
      domains: JSON.parse(u.domains || '[]'),
      skills: JSON.parse(u.skills || '[]')
    }));
    res.json(users);
  });
});

// ================= SMART FACULTY RECOMMENDATION ROUTE =================
app.post('/api/recommend-faculty', (req, res) => {
  const { project_domain } = req.body;
  
  db.all(`SELECT * FROM users WHERE role = 'faculty'`, [], (err, facultyRows) => {
    if (err) return res.status(500).json({ error: err.message });

    const facultyList = facultyRows.map(f => ({
      ...f,
      domains: JSON.parse(f.domains || '[]')
    }));

    // Score faculty based on domain match priority
    const scored = facultyList.map(f => {
      let score = 0;
      const fDomains = f.domains.map(d => d.toLowerCase());
      const pDomain = (project_domain || '').toLowerCase();

      if (fDomains.includes(pDomain)) {
        score += 10; // Exact match
      } else if (fDomains.some(d => d.includes(pDomain) || pDomain.includes(d))) {
        score += 5;  // Partial match
      } else {
        score += 1;  // General availability fallback
      }
      return { faculty: f, score };
    });

    // Sort by highest score descending
    scored.sort((a, b) => b.score - a.score);

    // Return Top 3 Priority Faculty Members
    const recommendations = scored.slice(0, 3).map((item, index) => ({
      priority: `Priority ${index + 1}`,
      name: item.faculty.name,
      designation: item.faculty.designation,
      branch: item.faculty.branch,
      email: item.faculty.email,
      domains: item.faculty.domains
    }));

    res.json(recommendations);
  });
});

// ================= PROJECT & MENTOR ROUTES =================

app.post('/api/projects', (req, res) => {
  const { creator_email, creator_role, topic, domain, team_size, required_skills, members, mentor_name, status } = req.body;
  if (!topic || domain === 'Select' || team_size === 'Select') {
    return res.status(400).json({ error: 'Please fill out topic, domain, and team size.' });
  }

  const sql = `
    INSERT INTO projects (creator_email, creator_role, topic, domain, team_size, required_skills, members, mentor_name, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  db.run(
    sql,
    [
      creator_email || 'guest@college.edu',
      creator_role || 'student',
      topic,
      domain,
      Number(team_size),
      JSON.stringify(required_skills || []),
      JSON.stringify(members || []),
      mentor_name || 'Unassigned',
      status || 'Pending Review'
    ],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, success: true });
    }
  );
});

app.get('/api/projects', (req, res) => {
  db.all(`SELECT * FROM projects ORDER BY id DESC`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const projects = rows.map(p => ({
      ...p,
      required_skills: JSON.parse(p.required_skills || '[]'),
      members: JSON.parse(p.members || '[]')
    }));
    res.json(projects);
  });
});

app.post('/api/projects/:id/mentor', (req, res) => {
  const { mentor_name, status } = req.body;
  db.run(
    `UPDATE projects SET mentor_name = ?, status = ? WHERE id = ?`,
    [mentor_name, status || 'Approved & Mentored', req.params.id],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true });
    }
  );
});

app.post('/api/projects/:id/join', (req, res) => {
  const { member } = req.body;
  db.get(`SELECT * FROM projects WHERE id = ?`, [req.params.id], (err, project) => {
    if (err || !project) return res.status(404).json({ error: 'Project not found' });

    const members = JSON.parse(project.members || '[]');
    if (members.length >= project.team_size) {
      return res.status(400).json({ error: 'Team is already full.' });
    }
    if (!members.some(m => m.email === member.email)) {
      members.push(member);
    }

    db.run(`UPDATE projects SET members = ? WHERE id = ?`, [JSON.stringify(members), req.params.id], (err) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ success: true, members });
    });
  });
});

// ================= COMMUNITY CHAT ROUTES =================

app.get('/api/messages/:room', (req, res) => {
  db.all(`SELECT * FROM messages WHERE room = ? ORDER BY id ASC`, [req.params.room], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/messages', (req, res) => {
  const { room, sender, text } = req.body;
  if (!room || !text) return res.status(400).json({ error: 'Message cannot be empty.' });

  db.run(`INSERT INTO messages (room, sender, text) VALUES (?, ?, ?)`, [room, sender || 'Anonymous', text], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: this.lastID, room, sender, text });
  });
});

app.listen(PORT, () => {
  console.log(`CollabSphere running at http://localhost:${PORT}`);
});