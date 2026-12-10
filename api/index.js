const express = require('express');
const cors = require('cors');
const admin = require('firebase-admin');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Initialize Firebase Admin once (safe for serverless reuse)
if (!admin.apps.length) {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    throw new Error('Missing FIREBASE_SERVICE_ACCOUNT environment variable.');
  }
  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();
const stateDocRef = db.collection('todoApp').doc('mainState');

const defaultData = {
  normalTasks: [
    { id: 'n1', title: 'Milk (Liters)', count: 2, completed: false },
    { id: 'n2', title: 'Apples', count: 6, completed: false }
  ],
  dailyTasks: [
    { id: 'd1', title: 'Drink Glasses of Water', targetCount: 8 },
    { id: 'd2', title: 'Exercise Session', targetCount: 1 }
  ],
  dailyLogs: {}
};

async function readData() {
  const snap = await stateDocRef.get();
  if (!snap.exists) {
    await stateDocRef.set(defaultData);
    return JSON.parse(JSON.stringify(defaultData));
  }
  return snap.data();
}

async function writeData(data) {
  await stateDocRef.set(data);
}

function getPrevDateStr(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().split('T')[0];
}

function isDayComplete(data, dateStr) {
  if (data.dailyTasks.length === 0) return false;
  const log = data.dailyLogs[dateStr];
  if (!log) return false;
  return data.dailyTasks.every(
    (task) => log[task.id] && log[task.id].currentCount >= task.targetCount
  );
}

function calculateStreaks(data, todayStr) {
  const completedDates = Object.keys(data.dailyLogs)
    .filter((dateStr) => isDayComplete(data, dateStr))
    .sort();

  const completedSet = new Set(completedDates);

  let currentStreak = 0;
  let cursor = completedSet.has(todayStr) ? todayStr : getPrevDateStr(todayStr);

  while (completedSet.has(cursor)) {
    currentStreak++;
    cursor = getPrevDateStr(cursor);
  }

  let bestStreak = 0;
  let run = 0;
  let prev = null;

  for (const dateStr of completedDates) {
    if (prev && getPrevDateStr(dateStr) === prev) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prev = dateStr;
  }

  return { currentStreak, bestStreak, completedDates };
}

// --- API ROUTES ---

app.get('/api/state', async (req, res) => {
  try {
    const today = req.query.today || new Date().toISOString().split('T')[0];
    const data = await readData();
    const streaks = calculateStreaks(data, today);
    res.json({ ...data, streaks });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/normal', async (req, res) => {
  try {
    const { title, count = 1 } = req.body;
    if (!title || !title.trim()) return res.status(400).json({ error: 'Title required' });

    const data = await readData();
    const newTask = {
      id: 'n_' + Date.now(),
      title: title.trim(),
      count: Math.max(1, Number(count) || 1),
      completed: false
    };
    data.normalTasks.push(newTask);
    await writeData(data);
    res.status(201).json(newTask);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/normal/:id', async (req, res) => {
  try {
    const data = await readData();
    const task = data.normalTasks.find((t) => t.id === req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    if (typeof req.body.delta === 'number') {
      task.count = Math.max(1, task.count + req.body.delta);
    }
    if (typeof req.body.completed === 'boolean') {
      task.completed = req.body.completed;
    }
    await writeData(data);
    res.json(task);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/normal/:id', async (req, res) => {
  try {
    const data = await readData();
    data.normalTasks = data.normalTasks.filter((t) => t.id !== req.params.id);
    await writeData(data);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/daily', async (req, res) => {
  try {
    const { title, targetCount = 1 } = req.body;
    if (!title || !title.trim()) return res.status(400).json({ error: 'Title required' });

    const data = await readData();
    const newTask = {
      id: 'd_' + Date.now(),
      title: title.trim(),
      targetCount: Math.max(1, Number(targetCount) || 1)
    };
    data.dailyTasks.push(newTask);
    await writeData(data);
    res.status(201).json(newTask);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/daily/:id', async (req, res) => {
  try {
    const data = await readData();
    const task = data.dailyTasks.find((t) => t.id === req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    if (typeof req.body.delta === 'number') {
      task.targetCount = Math.max(1, task.targetCount + req.body.delta);
    }
    await writeData(data);
    res.json(task);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/daily/:id', async (req, res) => {
  try {
    const data = await readData();
    data.dailyTasks = data.dailyTasks.filter((t) => t.id !== req.params.id);
    await writeData(data);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/daily/log', async (req, res) => {
  try {
    const { date, taskId, delta, toggle } = req.body;
    const data = await readData();
    const task = data.dailyTasks.find((t) => t.id === taskId);
    if (!task) return res.status(404).json({ error: 'Daily task not found' });

    if (!data.dailyLogs[date]) data.dailyLogs[date] = {};
    const entry = data.dailyLogs[date][taskId] || { currentCount: 0, completed: false };

    if (toggle) {
      const isDone = entry.currentCount >= task.targetCount;
      entry.currentCount = isDone ? 0 : task.targetCount;
    } else if (typeof delta === 'number') {
      entry.currentCount = Math.max(0, Math.min(task.targetCount, entry.currentCount + delta));
    }

    entry.completed = entry.currentCount >= task.targetCount;
    data.dailyLogs[date][taskId] = entry;

    await writeData(data);
    res.json({ entry });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

if (require.main === module) {
  app.use(express.static(path.join(__dirname, '..', 'public')));
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

module.exports = app;
