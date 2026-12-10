const API = '/api';

// Helper to get local YYYY-MM-DD
function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const todayStr = formatDate(new Date());
let selectedDate = todayStr;
let calendarCursor = new Date();
let appState = null;

// Mode switching
const btnNormal = document.getElementById('btn-normal');
const btnDaily = document.getElementById('btn-daily');
const normalSection = document.getElementById('normal-section');
const dailySection = document.getElementById('daily-section');

btnNormal.addEventListener('click', () => {
  btnNormal.classList.add('active');
  btnDaily.classList.remove('active');
  normalSection.classList.remove('hidden');
  dailySection.classList.add('hidden');
});

btnDaily.addEventListener('click', () => {
  btnDaily.classList.add('active');
  btnNormal.classList.remove('active');
  dailySection.classList.remove('hidden');
  normalSection.classList.add('hidden');
});

// Fetch latest state from backend
async function loadState() {
  const res = await fetch(`${API}/state?today=${todayStr}`);
  appState = await res.json();
  renderAll();
}

function renderAll() {
  renderNormalTasks();
  renderDailyTasks();
  renderStreaks();
  renderCalendar();
}

// --- NORMAL MODE RENDERING & ACTIONS ---
function renderNormalTasks() {
  const list = document.getElementById('normal-list');
  list.innerHTML = '';

  appState.normalTasks.forEach((task) => {
    const li = document.createElement('li');
    li.className = `task-item ${task.completed ? 'done' : ''}`;
    li.innerHTML = `
      <div class="task-left">
        <input type="checkbox" ${task.completed ? 'checked' : ''} />
        <span class="task-title">${task.title}</span>
      </div>
      <div class="task-controls">
        <div class="stepper">
          <button class="dec-btn">-</button>
          <span>${task.count}</span>
          <button class="inc-btn">+</button>
        </div>
        <button class="delete-btn" title="Delete">&times;</button>
      </div>
    `;

    li.querySelector('input[type="checkbox"]').addEventListener('change', async (e) => {
      await fetch(`${API}/normal/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: e.target.checked })
      });
      loadState();
    });

    li.querySelector('.dec-btn').addEventListener('click', async () => {
      await fetch(`${API}/normal/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delta: -1 })
      });
      loadState();
    });

    li.querySelector('.inc-btn').addEventListener('click', async () => {
      await fetch(`${API}/normal/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delta: 1 })
      });
      loadState();
    });

    li.querySelector('.delete-btn').addEventListener('click', async () => {
      await fetch(`${API}/normal/${task.id}`, { method: 'DELETE' });
      loadState();
    });

    list.appendChild(li);
  });
}

document.getElementById('normal-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const titleInput = document.getElementById('normal-title');
  const countInput = document.getElementById('normal-count');

  await fetch(`${API}/normal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: titleInput.value,
      count: Number(countInput.value)
    })
  });

  titleInput.value = '';
  countInput.value = 1;
  loadState();
});

// --- DAILY MODE RENDERING & ACTIONS ---
function renderDailyTasks() {
  document.getElementById('selected-date-label').textContent =
    selectedDate === todayStr ? 'Today' : selectedDate;

  const list = document.getElementById('daily-list');
  list.innerHTML = '';
  const dayLog = appState.dailyLogs[selectedDate] || {};

  appState.dailyTasks.forEach((task) => {
    const progress = dayLog[task.id]?.currentCount || 0;
    const isDone = progress >= task.targetCount;

    const li = document.createElement('li');
    li.className = `task-item ${isDone ? 'done' : ''}`;
    li.innerHTML = `
      <div class="task-left">
        <input type="checkbox" ${isDone ? 'checked' : ''} />
        <span class="task-title">${task.title}</span>
      </div>
      <div class="task-controls">
        <div class="stepper" title="Progress for selected day">
          <button class="dec-btn">-</button>
          <span>${progress} / ${task.targetCount}</span>
          <button class="inc-btn">+</button>
        </div>
        <button class="delete-btn" title="Remove daily habit">&times;</button>
      </div>
    `;

    li.querySelector('input[type="checkbox"]').addEventListener('change', async () => {
      await fetch(`${API}/daily/log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: selectedDate, taskId: task.id, toggle: true })
      });
      loadState();
    });

    li.querySelector('.dec-btn').addEventListener('click', async () => {
      await fetch(`${API}/daily/log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: selectedDate, taskId: task.id, delta: -1 })
      });
      loadState();
    });

    li.querySelector('.inc-btn').addEventListener('click', async () => {
      await fetch(`${API}/daily/log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: selectedDate, taskId: task.id, delta: 1 })
      });
      loadState();
    });

    li.querySelector('.delete-btn').addEventListener('click', async () => {
      await fetch(`${API}/daily/${task.id}`, { method: 'DELETE' });
      loadState();
    });

    list.appendChild(li);
  });
}

document.getElementById('daily-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const titleInput = document.getElementById('daily-title');
  const targetInput = document.getElementById('daily-target');

  await fetch(`${API}/daily`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: titleInput.value,
      targetCount: Number(targetInput.value)
    })
  });

  titleInput.value = '';
  targetInput.value = 1;
  loadState();
});

// --- STREAKS & CALENDAR ---
function renderStreaks() {
  const { currentStreak, bestStreak } = appState.streaks;
  document.getElementById('current-streak').textContent =
    `${currentStreak} ${currentStreak === 1 ? 'day' : 'days'}`;
  document.getElementById('best-streak').textContent =
    `${bestStreak} ${bestStreak === 1 ? 'day' : 'days'}`;
}

function renderCalendar() {
  const year = calendarCursor.getFullYear();
  const month = calendarCursor.getMonth();

  document.getElementById('calendar-month-year').textContent =
    calendarCursor.toLocaleString('default', { month: 'long', year: 'numeric' });

  const container = document.getElementById('calendar-days');
  container.innerHTML = '';

  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const completedSet = new Set(appState.streaks.completedDates);

  for (let i = 0; i < firstDayOfWeek; i++) {
    container.appendChild(document.createElement('div'));
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = formatDate(new Date(year, month, day));
    const cell = document.createElement('div');
    cell.className = 'cal-day';
    cell.textContent = day;

    if (completedSet.has(dateStr)) {
      cell.classList.add('complete');
    } else if (appState.dailyLogs[dateStr]) {
      const hasAnyProgress = Object.values(appState.dailyLogs[dateStr]).some(
        (entry) => entry.currentCount > 0
      );
      if (hasAnyProgress) cell.classList.add('partial');
    }

    if (dateStr === selectedDate) {
      cell.classList.add('selected');
    }

    cell.addEventListener('click', () => {
      selectedDate = dateStr;
      renderDailyTasks();
      renderCalendar();
    });

    container.appendChild(cell);
  }
}

document.getElementById('prev-month').addEventListener('click', () => {
  calendarCursor.setMonth(calendarCursor.getMonth() - 1);
  renderCalendar();
});

document.getElementById('next-month').addEventListener('click', () => {
  calendarCursor.setMonth(calendarCursor.getMonth() + 1);
  renderCalendar();
});

// Initial load
loadState();
