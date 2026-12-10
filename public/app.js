// 1. Replace PASTE_YOUR_API_KEY_HERE with your apiKey from Firebase Project Settings
const firebaseConfig = {
    apiKey: "AIzaSyAvC9Jhsc7_zHhNMvNqAmX95-Xnv4PfiOQ",
  authDomain: "to-do-1ae58.firebaseapp.com",
  projectId: "to-do-1ae58",
  storageBucket: "to-do-1ae58.firebasestorage.app",
  messagingSenderId: "397244902009",
  appId: "1:397244902009:web:ccd46f8b96849665a4c2a8",
  measurementId: "G-T4LHL707DW"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// State
let tasks = [];
let dailyLogs = {};
let viewDate = new Date();
let selectedDateStr = getLocalDateStr(new Date());

// DOM Elements
const taskForm = document.getElementById("task-form");
const taskInput = document.getElementById("task-input");
const taskMode = document.getElementById("task-mode");
const dailyList = document.getElementById("daily-list");
const normalList = document.getElementById("normal-list");
const currentStreakEl = document.getElementById("current-streak");
const bestStreakEl = document.getElementById("best-streak");
const dailyCountEl = document.getElementById("daily-count");
const normalCountEl = document.getElementById("normal-count");
const calendarGrid = document.getElementById("calendar-grid");
const calendarMonthEl = document.getElementById("calendar-month");
const selectedDayInfo = document.getElementById("selected-day-info");
const statusBanner = document.getElementById("status-banner");

document.getElementById("today-label").textContent = new Date().toLocaleDateString("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric"
});

// Local YYYY-MM-DD helper (avoids UTC timezone shifts)
function getLocalDateStr(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function showBanner(msg) {
  statusBanner.textContent = msg;
  statusBanner.classList.remove("hidden");
}

function hideBanner() {
  statusBanner.classList.add("hidden");
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Real-time Firestore listeners
function initFirestoreListeners() {
  if (firebaseConfig.apiKey === "PASTE_YOUR_API_KEY_HERE") {
    showBanner("Paste your Firebase apiKey into public/app.js to start syncing tasks.");
    return;
  }

  db.collection("tasks")
    .orderBy("createdAt", "asc")
    .onSnapshot(
      (snapshot) => {
        hideBanner();
        tasks = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        renderAll();
      },
      (err) => {
        console.error(err);
        showBanner("Firestore error: Make sure Firestore Rules are published with 'allow read, write: if true;'.");
      }
    );

  db.collection("dailyLogs").onSnapshot((snapshot) => {
    dailyLogs = {};
    snapshot.docs.forEach((doc) => {
      dailyLogs[doc.id] = doc.data();
    });
    renderStatsAndStreaks();
    renderCalendar();
    renderSelectedDayDetails();
  });
}

// Add new task
taskForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = taskInput.value.trim();
  const mode = taskMode.value;
  if (!title) return;

  taskInput.value = "";

  try {
    await db.collection("tasks").add({
      title,
      mode,
      completed: false,
      completedAt: null,
      completedDates: [],
      createdAt: Date.now()
    });
  } catch (err) {
    console.error(err);
    showBanner("Could not save task. Check your apiKey and Firestore Rules.");
  }
});

// Toggle completion
async function toggleTask(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;

  const todayStr = getLocalDateStr(new Date());
  const taskRef = db.collection("tasks").doc(taskId);

  if (task.mode === "daily") {
    const dates = Array.isArray(task.completedDates) ? [...task.completedDates] : [];
    const idx = dates.indexOf(todayStr);
    if (idx >= 0) {
      dates.splice(idx, 1);
    } else {
      dates.push(todayStr);
    }
    await taskRef.update({ completedDates: dates });
    await syncTodayLog(
      tasks.map((t) => (t.id === taskId ? { ...t, completedDates: dates } : t))
    );
  } else {
    const nextCompleted = !task.completed;
    const nextCompletedAt = nextCompleted ? todayStr : null;
    await taskRef.update({
      completed: nextCompleted,
      completedAt: nextCompletedAt
    });
    await syncTodayLog(
      tasks.map((t) =>
        t.id === taskId ? { ...t, completed: nextCompleted, completedAt: nextCompletedAt } : t
      )
    );
  }
}

// Delete task
async function deleteTask(taskId) {
  const remaining = tasks.filter((t) => t.id !== taskId);
  await db.collection("tasks").doc(taskId).delete();
  await syncTodayLog(remaining);
}

// Sync today's activity count for calendar and streak calculation
async function syncTodayLog(updatedTasks) {
  const todayStr = getLocalDateStr(new Date());
  const completedTitles = [];

  updatedTasks.forEach((t) => {
    if (t.mode === "daily" && Array.isArray(t.completedDates) && t.completedDates.includes(todayStr)) {
      completedTitles.push(`🔁 ${t.title}`);
    } else if (t.mode === "normal" && t.completed && t.completedAt === todayStr) {
      completedTitles.push(`📌 ${t.title}`);
    }
  });

  await db.collection("dailyLogs").doc(todayStr).set({
    date: todayStr,
    count: completedTitles.length,
    titles: completedTitles
  });
}

// Render lists, counters, streaks, and calendar
function renderAll() {
  renderTaskLists();
  renderStatsAndStreaks();
  renderCalendar();
  renderSelectedDayDetails();
}

function renderTaskLists() {
  const todayStr = getLocalDateStr(new Date());
  const dailyTasks = tasks.filter((t) => t.mode === "daily");
  const normalTasks = tasks.filter((t) => t.mode === "normal");

  dailyList.innerHTML = dailyTasks.length
    ? dailyTasks
        .map((t) => {
          const doneToday = Array.isArray(t.completedDates) && t.completedDates.includes(todayStr);
          return `
            <li class="task-item ${doneToday ? "done" : ""}">
              <label>
                <input type="checkbox" ${doneToday ? "checked" : ""} onchange="toggleTask('${t.id}')" />
                <span>${escapeHtml(t.title)}</span>
              </label>
              <button class="delete-btn" onclick="deleteTask('${t.id}')" title="Delete">✕</button>
            </li>
          `;
        })
        .join("")
    : `<li class="empty">No daily habits yet. Add one above!</li>`;

  normalList.innerHTML = normalTasks.length
    ? normalTasks
        .map(
          (t) => `
            <li class="task-item ${t.completed ? "done" : ""}">
              <label>
                <input type="checkbox" ${t.completed ? "checked" : ""} onchange="toggleTask('${t.id}')" />
                <span>${escapeHtml(t.title)}</span>
              </label>
              <button class="delete-btn" onclick="deleteTask('${t.id}')" title="Delete">✕</button>
            </li>
          `
        )
        .join("")
    : `<li class="empty">No normal tasks yet. Add one above!</li>`;
}

function renderStatsAndStreaks() {
  const todayStr = getLocalDateStr(new Date());
  const dailyTasks = tasks.filter((t) => t.mode === "daily");
  const normalTasks = tasks.filter((t) => t.mode === "normal");

  const dailyDoneToday = dailyTasks.filter(
    (t) => Array.isArray(t.completedDates) && t.completedDates.includes(todayStr)
  ).length;
  const normalDoneTotal = normalTasks.filter((t) => t.completed).length;

  dailyCountEl.textContent = `${dailyDoneToday}/${dailyTasks.length}`;
  normalCountEl.textContent = `${normalDoneTotal}/${normalTasks.length}`;

  // Calculate streaks from active dates in dailyLogs
  const activeDates = Object.values(dailyLogs)
    .filter((log) => log.count > 0)
    .map((log) => log.date)
    .sort();

  const activeSet = new Set(activeDates);

  // Current streak (counts back from today, or yesterday if today isn't done yet)
  let currentStreak = 0;
  const cursor = new Date();
  if (!activeSet.has(getLocalDateStr(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeSet.has(getLocalDateStr(cursor))) {
    currentStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Best streak across all history
  let bestStreak = 0;
  let running = 0;
  let prevDate = null;

  activeDates.forEach((dateStr) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    const curr = new Date(y, m - 1, d);
    if (prevDate) {
      const diffDays = Math.round((curr - prevDate) / (1000 * 60 * 60 * 24));
      running = diffDays === 1 ? running + 1 : 1;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevDate = curr;
  });

  currentStreakEl.textContent = currentStreak;
  bestStreakEl.textContent = bestStreak;
}

function renderCalendar() {
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const todayStr = getLocalDateStr(new Date());

  calendarMonthEl.textContent = viewDate.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric"
  });

  const firstDayIdx = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let html = "";
  for (let i = 0; i < firstDayIdx; i++) {
    html += `<div class="cal-cell empty"></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const log = dailyLogs[dateStr];
    const hasActivity = log && log.count > 0;
    const isToday = dateStr === todayStr;
    const isSelected = dateStr === selectedDateStr;

    html += `
      <button
        type="button"
        class="cal-cell ${hasActivity ? "active-day" : ""} ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}"
        onclick="selectCalendarDay('${dateStr}')"
      >
        <span>${day}</span>
        ${hasActivity ? `<small>🔥${log.count}</small>` : ""}
      </button>
    `;
  }

  calendarGrid.innerHTML = html;
}

function selectCalendarDay(dateStr) {
  selectedDateStr = dateStr;
  renderCalendar();
  renderSelectedDayDetails();
}

function renderSelectedDayDetails() {
  const log = dailyLogs[selectedDateStr];
  if (!log || !log.count) {
    selectedDayInfo.innerHTML = `<strong>${selectedDateStr}:</strong> No tasks completed on this date.`;
    return;
  }
  const items = (log.titles || []).map((t) => `<li>${escapeHtml(t)}</li>`).join("");
  selectedDayInfo.innerHTML = `
    <strong>${selectedDateStr} (${log.count} completed):</strong>
    <ul>${items}</ul>
  `;
}

document.getElementById("prev-month").addEventListener("click", () => {
  viewDate.setMonth(viewDate.getMonth() - 1);
  renderCalendar();
});

document.getElementById("next-month").addEventListener("click", () => {
  viewDate.setMonth(viewDate.getMonth() + 1);
  renderCalendar();
});

initFirestoreListeners();