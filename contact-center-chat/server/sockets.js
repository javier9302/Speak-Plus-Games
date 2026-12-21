// Live messages between the server and the browsers (Socket.IO).
//
// Each browser says who it is when it connects (socket.handshake.auth):
//   { kind: 'student', token }   a phone (token = null before it joins a room)
//   { kind: 'teacher', key }     the teacher dashboard
//   { kind: 'projector', key }   the projector window
//
// Phones reconnect by themselves after sleep or a Wi-Fi drop and send their
// token again, so they come back to the same room, the same role and the
// whole chat history. The rules are in classroom.js.
//
// Socket.IO "rooms" used here (groups of connections):
//   'teacher'          the dashboard(s) and the projector
//   'room:<roomId>'    the phones in one chat room
//   'student:<id>'     all tabs of one student (to remove them, for example)
//
// Messages FROM a phone:   join, role, send, typing, leave
// Messages TO a phone:     view (everything it shows), message, typing, closed
// Messages FROM teacher:   createRoom, renameRoom, setScenario, endRoom, resetRoom, endAll,
//                          setRole, removeStudent, send, typing, project
// Messages TO teacher:     state (all rooms), message, typing, scenarios

export function setupSockets({ io, classroom, keyOk, save, scenarios, exportSnapshot }) {
  // ---------- Helpers ----------

  /** Send the full picture to the teacher dashboard and the projector. */
  const pushTeacher = () => io.to('teacher').emit('state', classroom.teacherView());

  /** Send each phone in a room its own view (each side sees only its own card). */
  const pushRoom = (roomId) => {
    for (const s of classroom.studentsIn(roomId)) {
      io.to(`student:${s.id}`).emit('view', classroom.studentView(s));
    }
  };

  /** Tell a student's phone(s) that they are out, and take them out of the room's group. */
  const closeStudent = (studentId, roomId, reason) => {
    io.to(`student:${studentId}`).emit('closed', { reason });
    io.in(`student:${studentId}`).socketsLeave([`room:${roomId}`, `student:${studentId}`]);
  };

  const changed = (roomId) => {
    if (roomId) pushRoom(roomId);
    pushTeacher();
    save();
  };

  /** Attach a connection to a student, so the next messages know who is talking. */
  const attach = (socket, student) => {
    socket.data.studentId = student.id;
    student.online += 1;
    socket.join([`room:${student.roomId}`, `student:${student.id}`]);
    socket.emit('view', classroom.studentView(student));
  };

  /** Run a handler; reply to the browser with its result or a friendly error. */
  const safe = (fn) => (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      reply(fn(data || {}) || { ok: true });
    } catch (err) {
      console.error(err);
      reply({ error: 'Something went wrong. Please try again.' });
    }
  };

  // Online, anybody could try PINs one by one: allow 15 wrong PINs per address per 10 minutes.
  const wrongPins = new Map(); // ip → { count, since }
  const ipOf = (socket) =>
    String(socket.handshake.headers['x-forwarded-for'] || socket.handshake.address || '').split(',')[0].trim();
  const tooManyPins = (ip) => {
    const w = wrongPins.get(ip);
    if (w && Date.now() - w.since > 10 * 60 * 1000) wrongPins.delete(ip);
    return (wrongPins.get(ip)?.count || 0) >= 15;
  };
  const wrongPin = (ip) => {
    const w = wrongPins.get(ip) || { count: 0, since: Date.now() };
    w.count += 1;
    wrongPins.set(ip, w);
  };

  // ---------- Connections ----------

  io.on('connection', (socket) => {
    const auth = socket.handshake.auth || {};

    if (auth.kind === 'teacher' || auth.kind === 'projector') {
      if (!keyOk(auth.key)) {
        socket.emit('auth-failed');
        socket.disconnect(true);
        return;
      }
      socket.join('teacher');
      socket.emit('scenarios', { list: scenarios.list(), error: scenarios.error() });
      socket.emit('state', classroom.teacherView());
      if (auth.kind === 'teacher') teacherHandlers(socket);
      return;
    }

    // ----- A phone -----
    if (auth.token) {
      const student = classroom.byToken(auth.token);
      if (student && classroom.rooms.has(student.roomId)) {
        attach(socket, student);
        pushTeacher(); // the "online" dot
      } else {
        // The room was ended, or the teacher removed this student.
        socket.emit('closed', { reason: 'gone' });
      }
    }
    studentHandlers(socket);
  });

  // ---------- Phone ----------

  function studentHandlers(socket) {
    const me = () => classroom.students.get(socket.data.studentId) || null;

    socket.on('join', safe(({ name, pin }) => {
      const ip = ipOf(socket);
      if (tooManyPins(ip)) return { error: 'Too many wrong PINs. Please ask your teacher, then wait a few minutes.' };
      const result = classroom.join({ name, pin });
      if (result.error) {
        if (result.badPin) wrongPin(ip);
        return { error: result.error };
      }
      const old = me();
      if (old) {
        classroom.removeStudent(old.id); // joining again = leave the old room
        closeStudent(old.id, old.roomId, 'left');
        changed(old.roomId);
      }
      attach(socket, result.student);
      changed(result.room.id);
      return { ok: true, token: result.student.token };
    }));

    socket.on('role', safe(({ role }) => {
      const student = me();
      if (!student) return { error: 'gone' };
      const result = classroom.pickRole(student.id, role);
      if (result.error) {
        pushRoom(student.roomId); // show who took it
        return result;
      }
      changed(student.roomId);
      return { ok: true };
    }));

    socket.on('send', safe(({ text, clientId }) => {
      const student = me();
      if (!student) return { error: 'gone' };
      const result = classroom.addMessage({ roomId: student.roomId, studentId: student.id, text, clientId });
      if (result.error) return { error: result.error };
      if (result.duplicate) return { ok: true };
      sendMessage(result.room.id, result.message);
      return { ok: true };
    }));

    socket.on('typing', ({ on } = {}) => {
      const student = me();
      const role = student && classroom.roleOf(student);
      if (!role) return;
      const payload = { roomId: student.roomId, role, name: student.name, on: !!on };
      socket.to(`room:${student.roomId}`).emit('typing', payload);
      io.to('teacher').emit('typing', payload);
    });

    socket.on('leave', safe(() => {
      const student = me();
      if (!student) return { ok: true };
      classroom.removeStudent(student.id);
      closeStudent(student.id, student.roomId, 'left');
      socket.data.studentId = null;
      changed(student.roomId);
      return { ok: true };
    }));

    socket.on('disconnect', () => {
      const student = me();
      if (!student) return;
      student.online = Math.max(0, student.online - 1);
      const role = classroom.roleOf(student);
      if (role) {
        const payload = { roomId: student.roomId, role, name: student.name, on: false };
        io.to(`room:${student.roomId}`).emit('typing', payload);
        io.to('teacher').emit('typing', payload);
      }
      pushTeacher();
    });
  }

  /** A new chat message: to the phones in the room, the dashboard and the projector. */
  function sendMessage(roomId, message) {
    io.to(`room:${roomId}`).emit('message', message);
    io.to('teacher').emit('message', { roomId, message });
    save();
  }

  // ---------- Teacher ----------

  function teacherHandlers(socket) {
    socket.on('createRoom', safe(({ name, scenarioId }) => {
      const room = classroom.createRoom({ name, scenarioId });
      changed(null);
      return { ok: true, roomId: room.id, pin: room.pin };
    }));

    socket.on('renameRoom', safe(({ roomId, name }) => {
      if (!classroom.renameRoom(roomId, name)) return { error: 'Room not found.' };
      changed(roomId);
    }));

    socket.on('setScenario', safe(({ roomId, scenarioId }) => {
      if (!classroom.setScenario(roomId, scenarioId)) return { error: 'Room not found.' };
      changed(roomId);
    }));

    /** End one room. Its chat is saved in exports/ first. Returns the saved file name. */
    const endOne = (roomId) => {
      const result = classroom.endRoom(roomId);
      if (!result) return null;
      for (const id of result.studentIds) closeStudent(id, roomId, 'ended');
      return result.snapshot ? exportSnapshot(result.snapshot).name : '';
    };

    socket.on('endRoom', safe(({ roomId }) => {
      const saved = endOne(roomId);
      if (saved === null) return { error: 'Room not found.' };
      changed(null);
      return { ok: true, saved };
    }));

    socket.on('endAll', safe(() => {
      const saved = [...classroom.rooms.keys()].map(endOne).filter(Boolean);
      changed(null);
      return { ok: true, saved };
    }));

    socket.on('resetRoom', safe(({ roomId }) => {
      const result = classroom.resetRoom(roomId);
      if (!result) return { error: 'Room not found.' };
      const saved = result.snapshot ? exportSnapshot(result.snapshot).name : '';
      changed(roomId);
      return { ok: true, saved };
    }));

    socket.on('setRole', safe(({ studentId, role }) => {
      const result = classroom.setRole(studentId, role || null);
      if (!result) return { error: 'Student not found.' };
      changed(result.room.id);
    }));

    socket.on('removeStudent', safe(({ studentId }) => {
      const result = classroom.removeStudent(studentId);
      if (!result) return { error: 'Student not found.' };
      closeStudent(studentId, result.student.roomId, 'removed');
      changed(result.student.roomId);
    }));

    socket.on('send', safe(({ roomId, text, clientId }) => {
      const result = classroom.addMessage({ roomId, studentId: null, text, clientId });
      if (result.error) return { error: result.error };
      if (!result.duplicate) sendMessage(roomId, result.message);
      return { ok: true };
    }));

    socket.on('typing', ({ roomId, on } = {}) => {
      const room = classroom.rooms.get(roomId);
      if (!room || !classroom.teacherIsCustomer(room)) return;
      const payload = { roomId, role: 'customer', name: 'Teacher', on: !!on };
      io.to(`room:${roomId}`).emit('typing', payload);
      socket.to('teacher').emit('typing', payload);
    });

    socket.on('project', safe(({ roomId }) => {
      classroom.projected = roomId && classroom.rooms.has(roomId) ? roomId : null;
      changed(null);
    }));

    socket.on('scenarios', safe(() => ({ list: scenarios.list(), error: scenarios.error() })));
  }
}
