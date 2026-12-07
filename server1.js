const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database('./collabsphere.db', (err) => {
  if (err) console.error('Database error:', err.message);
  else console.log('Connected to SQLite database.');
});

// Create database tables with Role & Faculty support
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

  db.get(`SELECT COUNT(*) as count FROM messages`, (err, row) => {
    if (row && row.count === 0) {
      const stmt = db.prepare(`INSERT INTO messages (room, sender, text) VALUES (?, ?, ?)`);
      stmt.run('AI & Machine Learning', 'Rohan Verma', 'Anyone working on computer vision for attendance systems?');
      stmt.run('Web Development', 'Sneha Patel', 'Looking for a backend teammate familiar with Node and SQLite.');
      stmt.run('Hackathon Squad', 'Prof. A. Sharma (Faculty)', 'Final year project synopsis submissions are due this Friday.');
      stmt.finalize();
    }
  });
});

// ================= AUTH ROUTES =================

app.post('/api/register', (req, res) => {
  const { role, name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'All fields are required.' });
  }

  // Enforce college email check for faculty
  if (role === 'faculty' && !/(\.edu|\.ac\.in|college)/i.test(email)) {
    return res.status(400).json({ error: 'Faculty must register with a valid college email (.edu or .ac.in).' });
  }

  const sql = `INSERT INTO users (role, name, email, password, domains, skills) VALUES (?, ?, ?, ?, '[]', '[]')`;
  db.run(sql, [role || 'student', name, email, password], function (err) {
    if (err) {
      return res.status(400).json({ error: 'Email already registered.' });
    }
    res.json({
      id: this.lastID,
      role: role || 'student',
      name,
      email,
      branch: 'Select',
      designation: 'Assistant Professor',
      bio: '',
      domains: [],
      skills: []
    });
  });
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  db.get(`SELECT * FROM users WHERE email = ? AND password = ?`, [email, password], (err, user) => {
    if (err || !user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    res.json({
      id: user.id,
      role: user.role || 'student',
      name: user.name,
      email: user.email,
      branch: user.branch || 'Select',
      designation: user.designation || 'Assistant Professor',
      bio: user.bio || '',
      domains: JSON.parse(user.domains || '[]'),
      skills: JSON.parse(user.skills || '[]')
    });
  });
});

// ================= PROFILE ROUTES (STUDENT & FACULTY) =================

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

// ================= PROJECT & FACULTY MENTOR ROUTES =================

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

// Faculty endpoint: Approve or adopt a student project as Mentor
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