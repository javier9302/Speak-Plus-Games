// The classroom: all rooms, all students and all messages.
//
// This file knows nothing about the network. The socket code (sockets.js)
// calls these methods and then sends the results to the browsers.
// That keeps the rules in one place and lets tests/unit.mjs check them.
//
// Words used here:
//   room     = one chat ("Line 1"), with a 4-digit PIN, at most one agent and one customer
//   student  = a phone that joined with a name and a PIN
//   role     = 'agent' or 'customer' (or null = joined but not chosen yet)
//   session  = a room's chat number: Reset starts a new session with the same PIN

import crypto from 'node:crypto';

export const ROLES = ['agent', 'customer'];
const MAX_TEXT = 1000; // longest message, in characters
const MAX_NAME = 24;

/** Random id, safe to put in a URL. */
const newId = (bytes = 6) => crypto.randomBytes(bytes).toString('hex');

/** Clean user text: trim, no control characters, limited length. */
export function cleanText(text, max) {
  return String(text ?? '')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

export class Classroom {
  /**
   * @param {object} o
   * @param {() => Array} o.getScenarios  returns the scenario list (read from scenarios.json)
   * @param {() => number} [o.now]       clock (the tests can fake it)
   */
  constructor({ getScenarios, now = () => Date.now() }) {
    this.getScenarios = getScenarios;
    this.now = now;
    this.rooms = new Map(); // id → room
    this.students = new Map(); // id → student
    this.archive = []; // finished chats (ended or reset rooms) that had messages, for "Export all"
    this.projected = null; // id of the room on the projector (null = show the join QR)
    this.roomCount = 0; // for the default name "Line N"
  }

  // ---------- Rooms ----------

  /** A 4-digit PIN that no open room is using. */
  newPin() {
    const used = new Set([...this.rooms.values()].map((r) => r.pin));
    if (used.size >= 9000) throw new Error('Too many rooms');
    let pin;
    do pin = String(1000 + crypto.randomInt(9000));
    while (used.has(pin));
    return pin;
  }

  createRoom({ name, scenarioId = null } = {}) {
    this.roomCount += 1;
    const room = {
      id: newId(),
      name: cleanText(name, 30) || `Line ${this.roomCount}`,
      pin: this.newPin(),
      scenarioId: this.scenarioExists(scenarioId) ? scenarioId : null,
      session: 1,
      startedAt: this.now(),
      messages: [],
      seq: 0, // message counter
      seenClientIds: [], // last client ids, so a message re-sent after a reconnect is not doubled
      agent: null, // student id
      customer: null, // student id
      readyAt: null, // when the room got its players (for the "idle" status)
    };
    this.rooms.set(room.id, room);
    return room;
  }

  scenarioExists(id) {
    return !!id && this.getScenarios().some((s) => s.id === id);
  }

  scenario(id) {
    return this.getScenarios().find((s) => s.id === id) || null;
  }

  setScenario(roomId, scenarioId) {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    room.scenarioId = this.scenarioExists(scenarioId) ? scenarioId : null;
    return room;
  }

  renameRoom(roomId, name) {
    const room = this.rooms.get(roomId);
    const clean = cleanText(name, 30);
    if (room && clean) room.name = clean;
    return room;
  }

  /**
   * A copy of the chat as it is now, for the transcript.
   * Includes the player names, so it still works after the students leave.
   */
  snapshot(room) {
    const nameOf = (id) => this.students.get(id)?.name || null;
    return {
      id: room.id,
      name: room.name,
      pin: room.pin,
      session: room.session,
      startedAt: room.startedAt,
      endedAt: this.now(),
      scenario: this.scenario(room.scenarioId),
      agentName: nameOf(room.agent),
      customerName: nameOf(room.customer),
      messages: room.messages.map((m) => ({ ...m })),
    };
  }

  /** Keep a finished chat for "Export all" (only if somebody wrote something). */
  keep(room) {
    if (!room.messages.length) return null;
    const snap = this.snapshot(room);
    this.archive.push(snap);
    return snap;
  }

  /**
   * End a room: the students go back to the join screen.
   * Returns { room, snapshot, studentIds } or null.
   */
  endRoom(roomId) {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const snapshot = this.keep(room);
    const studentIds = this.studentsIn(roomId).map((s) => s.id);
    for (const id of studentIds) this.students.delete(id);
    this.rooms.delete(roomId);
    if (this.projected === roomId) this.projected = null;
    return { room, snapshot, studentIds };
  }

  /** Reset: clear the chat, keep the PIN, the name, the scenario and the players. */
  resetRoom(roomId) {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const snapshot = this.keep(room);
    room.messages = [];
    room.seenClientIds = [];
    room.session += 1;
    room.startedAt = this.now();
    room.readyAt = room.agent ? this.now() : null;
    return { room, snapshot };
  }

  // ---------- Students ----------

  studentsIn(roomId) {
    return [...this.students.values()].filter((s) => s.roomId === roomId);
  }

  findByPin(pin) {
    const p = String(pin ?? '').replace(/\D/g, '');
    return [...this.rooms.values()].find((r) => r.pin === p) || null;
  }

  /**
   * A phone joins with a name and a PIN.
   * Returns { student } or { error } (error is a short message for the student).
   */
  join({ name, pin }) {
    const clean = cleanText(name, MAX_NAME);
    if (!clean) return { error: 'Please type your name.' };
    const room = this.findByPin(pin);
    if (!room) return { error: 'No room with this PIN. Please check the PIN with your teacher.', badPin: true };
    const student = {
      id: newId(),
      token: newId(16), // the phone keeps this to come back after sleep or a reload
      name: clean,
      roomId: room.id,
      online: 0, // number of open connections (tabs) of this student
    };
    this.students.set(student.id, student);
    return { student, room };
  }

  byToken(token) {
    if (!token) return null;
    for (const s of this.students.values()) if (s.token === token) return s;
    return null;
  }

  roleOf(student) {
    const room = this.rooms.get(student.roomId);
    if (!room) return null;
    if (room.agent === student.id) return 'agent';
    if (room.customer === student.id) return 'customer';
    return null;
  }

  /**
   * The student picks a role. Returns { ok } or { error, takenBy }.
   */
  pickRole(studentId, role) {
    const student = this.students.get(studentId);
    const room = student && this.rooms.get(student.roomId);
    if (!room || !ROLES.includes(role)) return { error: 'Something went wrong. Please try again.' };
    const holder = room[role];
    if (holder && holder !== studentId) {
      return { error: 'taken', takenBy: this.students.get(holder)?.name || 'someone' };
    }
    this.clearRole(room, studentId);
    room[role] = studentId;
    if (role === 'agent' && !room.readyAt) room.readyAt = this.now();
    return { ok: true, room };
  }

  /**
   * The teacher sets a student's role (null = back to "choose a role").
   * If somebody else had that role, they go back to "choose a role".
   * Returns { room, moved } where moved = id of the student who lost the role, or null.
   */
  setRole(studentId, role) {
    const student = this.students.get(studentId);
    const room = student && this.rooms.get(student.roomId);
    if (!room) return null;
    this.clearRole(room, studentId);
    let moved = null;
    if (ROLES.includes(role)) {
      if (room[role] && room[role] !== studentId) moved = room[role];
      room[role] = studentId;
      if (role === 'agent' && !room.readyAt) room.readyAt = this.now();
    }
    return { room, moved };
  }

  clearRole(room, studentId) {
    for (const r of ROLES) if (room[r] === studentId) room[r] = null;
  }

  /** Remove a student from their room (teacher's button, or "Leave" on the phone). */
  removeStudent(studentId) {
    const student = this.students.get(studentId);
    if (!student) return null;
    const room = this.rooms.get(student.roomId);
    if (room) this.clearRole(room, studentId);
    this.students.delete(studentId);
    return { student, room };
  }

  // ---------- Messages ----------

  /** Can the teacher type in this room? Only as the customer, when no student is the customer. */
  teacherIsCustomer(room) {
    return !room.customer;
  }

  /**
   * Add a message.
   * @param {object} o
   * @param {string} o.roomId
   * @param {string|null} o.studentId  null = the teacher
   * @param {string} o.text
   * @param {string} [o.clientId]      id made by the phone, to ignore the same message sent twice
   * Returns { message, room } or { error } or { duplicate: true }.
   */
  addMessage({ roomId, studentId = null, text, clientId }) {
    const room = this.rooms.get(roomId);
    if (!room) return { error: 'This room is closed.' };
    const clean = cleanText(text, MAX_TEXT);
    if (!clean) return { error: 'Empty message.' };

    let role;
    let name;
    if (studentId) {
      const student = this.students.get(studentId);
      if (!student || student.roomId !== roomId) return { error: 'You are not in this room.' };
      role = this.roleOf(student);
      if (!role) return { error: 'Please choose a role first.' };
      name = student.name;
    } else {
      if (!this.teacherIsCustomer(room)) return { error: 'A student is the customer in this room.' };
      role = 'customer';
      name = 'Teacher';
    }

    if (clientId) {
      const key = String(clientId).slice(0, 40);
      if (room.seenClientIds.includes(key)) return { duplicate: true };
      room.seenClientIds.push(key);
      if (room.seenClientIds.length > 200) room.seenClientIds.shift();
    }

    room.seq += 1;
    const message = {
      id: room.seq,
      role, // 'agent' or 'customer'
      name,
      teacher: !studentId,
      text: clean,
      ts: this.now(),
      clientId: clientId ? String(clientId).slice(0, 40) : undefined,
    };
    room.messages.push(message);
    return { message, room };
  }

  // ---------- What each screen gets ----------

  playerInfo(id) {
    const s = id && this.students.get(id);
    return s ? { id: s.id, name: s.name, online: s.online > 0 } : null;
  }

  /** Everything about a room, for the teacher dashboard and the projector. */
  teacherRoomView(room) {
    const sc = this.scenario(room.scenarioId);
    return {
      id: room.id,
      name: room.name,
      pin: room.pin,
      session: room.session,
      scenarioId: sc ? sc.id : null,
      scenarioTitle: sc ? sc.title : 'Free chat',
      startedAt: room.startedAt,
      readyAt: room.readyAt,
      agent: this.playerInfo(room.agent),
      customer: this.playerInfo(room.customer),
      waiting: this.studentsIn(room.id)
        .filter((s) => !this.roleOf(s))
        .map((s) => this.playerInfo(s.id)),
      messages: room.messages,
    };
  }

  teacherView() {
    return {
      rooms: [...this.rooms.values()].map((r) => this.teacherRoomView(r)),
      projected: this.projected,
      archived: this.archive.length,
    };
  }

  /**
   * What one phone gets. Each side sees only its own scenario card:
   * the agent must not read the customer's problem before the chat!
   */
  studentView(student) {
    const room = this.rooms.get(student.roomId);
    if (!room) return null;
    const role = this.roleOf(student);
    const sc = this.scenario(room.scenarioId);
    const holder = (r) => {
      const p = this.playerInfo(room[r]);
      return p ? { name: p.name, me: p.id === student.id } : null;
    };
    return {
      me: { id: student.id, name: student.name, role },
      room: { id: room.id, name: room.name, pin: room.pin, session: room.session },
      roles: { agent: holder('agent'), customer: holder('customer') },
      teacherIsCustomer: !room.customer,
      scenario: sc
        ? { title: sc.title, level: sc.level, card: role ? { role, ...sc[role] } : null }
        : null,
      messages: role ? room.messages : [],
    };
  }

  // ---------- Saving to disk (so a crash or restart keeps the rooms) ----------

  toJSON() {
    return {
      rooms: [...this.rooms.values()],
      students: [...this.students.values()].map((s) => ({ ...s, online: 0 })),
      archive: this.archive,
      projected: this.projected,
      roomCount: this.roomCount,
    };
  }

  load(data) {
    if (!data || !Array.isArray(data.rooms)) return;
    this.rooms = new Map(data.rooms.map((r) => [r.id, r]));
    this.students = new Map((data.students || []).map((s) => [s.id, { ...s, online: 0 }]));
    // Finished chats from earlier days are already in the exports/ folder: keep only today's.
    const today = new Date(this.now()).toDateString();
    this.archive = (Array.isArray(data.archive) ? data.archive : []).filter(
      (a) => new Date(a.endedAt).toDateString() === today,
    );
    this.projected = this.rooms.has(data.projected) ? data.projected : null;
    this.roomCount = Number(data.roomCount) || this.rooms.size;
  }
}
