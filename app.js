    (() => {
      const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
      const appBackupFormat = "foc-timetable-backup";
      const appBackupVersion = 1;
      const appBackupMaxBytes = 5 * 1024 * 1024;
      const appBackupStorageKeys = [
        "timetable-groups",
        "timetable-meetings",
        "timetable-user-schedule",
        "timetable-meeting-reminders"
      ];
      const defaultTimetableDataLabel = "FOC Fall 2026";
      const meetingDurationMinutes = 60;
      const reminderGraceMinutes = 5;
      const otherMeetingLocationValue = "__other_location__";
      const meetingReminderOptions = [
        { minutes: 1440, label: "1 day before" },
        { minutes: 120, label: "2 hours before" },
        { minutes: 60, label: "1 hour before" },
        { minutes: 30, label: "30 minutes before" },
        { minutes: 0, label: "At meeting time" }
      ];
      const periods = [
        { id: "all", label: "Whole day", start: "08:00", end: "21:00" },
        { id: "day", label: "Day", start: "08:00", end: "17:10" },
        { id: "first", label: "1st half", start: "08:00", end: "12:30" },
        { id: "second", label: "2nd half", start: "12:30", end: "17:10" },
        { id: "evening", label: "Evening", start: "18:00", end: "21:00" },
        { id: "custom", label: "Custom", start: "08:00", end: "17:00" }
      ];
      const state = {
        rows: window.TIMETABLE_DATA.rows,
        people: window.TIMETABLE_DATA.faculty.map((person) => ({ ...person })),
        selected: new Set(),
        selectedByView: { faculty: new Set(), rooms: new Set() },
        groupTableFacultyIds: new Set(),
        selectedDays: new Set(["Mon"]),
        period: "all",
        view: "faculty",
        departmentFilter: "all",
        layout: "cards",
        query: "",
        freeOnly: false,
        customStart: "08:00",
        customEnd: "17:00",
        substituteAbsenceId: "",
        substituteDay: "",
        substituteDate: "",
        substituteStart: "",
        substituteEnd: "",
        substituteScope: "same",
        substituteSearchMode: "simple",
        substituteResults: [],
        substituteRequests: [],
        substituteRequestCounter: 0,
        substituteMultiDayResults: [],
        collapsedSubstituteResults: new Set(),
        substituteBulkAssignments: new Map(),
        substituteFormCleared: false,
        substituteClassesClosed: new Set(),
        substituteActiveClassesDay: "",
        substituteActiveContextDate: "",
        substituteActiveContextCourse: "",
        substituteActiveCourseKey: "",
        substituteAvailabilityMode: "class",
        substituteClassesCleared: false,
        substituteClassesHidden: false,
        dismissedSubstituteQuickPicks: new Set(),
        substituteQuickPicksClosed: false,
        dataLabel: defaultTimetableDataLabel,
        manualEntryCount: 0
      };
      let groupDialogMode = "create";
      let editingGroupIndex = -1;
      let draftGroupIds = new Set();
      let customFacultyConfirmed = false;
      let courseTransferFacultyId = "";
      let courseTransferDepartures = [];
      let courseTransferAssignments = new Map();
      let draftMeetingAgenda = [];
      let draftMeetingTasks = [];
      let draftMeetingAttendeeIds = new Set();
      let editingMeetingId = "";
      let activeMeetingView = "list";
      let activeMeetingId = "";
      let activeMeetingFilter = "all";
      let installPromptEvent = null;
      const el = (id) => document.getElementById(id);
      const mobileDisclosureQuery = window.matchMedia("(max-width: 520px)");
      const filterPanelDisclosure = el("filterPanelDisclosure");
      const filterPanelSummary = filterPanelDisclosure.querySelector("summary");
      const mobileFilterContent = el("mobileFilterContent");
      const disclosureAnimations = new WeakMap();
      function stopDisclosureAnimation(panel) {
        const animation = disclosureAnimations.get(panel);
        if (animation) {
          animation.cancel();
          disclosureAnimations.delete(panel);
        }
        panel.style.removeProperty("height");
        panel.style.removeProperty("overflow");
        panel.style.removeProperty("opacity");
      }
      function animateDisclosureFade(panel, expanded, onFinish) {
        const currentOpacity = Number(getComputedStyle(panel).opacity);
        const previousAnimation = disclosureAnimations.get(panel);
        if (previousAnimation) previousAnimation.cancel();
        const animation = panel.animate([
          { opacity: currentOpacity },
          { opacity: expanded ? 1 : 0 }
        ], {
          duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)"
        });
        disclosureAnimations.set(panel, animation);
        animation.onfinish = () => {
          if (disclosureAnimations.get(panel) !== animation) return;
          disclosureAnimations.delete(panel);
          animation.cancel();
          panel.style.removeProperty("opacity");
          onFinish();
        };
      }
      function animateDisclosurePanel(panel, expanded, onFinish) {
        const currentHeight = panel.getBoundingClientRect().height;
        const currentOpacity = currentHeight > 0 ? Number(getComputedStyle(panel).opacity) : 0;
        const previousAnimation = disclosureAnimations.get(panel);
        if (previousAnimation) previousAnimation.cancel();
        panel.style.overflow = "hidden";
        const animation = panel.animate([
          { height: `${currentHeight}px`, opacity: currentOpacity },
          { height: `${expanded ? panel.scrollHeight : 0}px`, opacity: expanded ? 1 : 0 }
        ], {
          duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)"
        });
        disclosureAnimations.set(panel, animation);
        animation.onfinish = () => {
          if (disclosureAnimations.get(panel) !== animation) return;
          disclosureAnimations.delete(panel);
          animation.cancel();
          panel.style.removeProperty("height");
          panel.style.removeProperty("overflow");
          onFinish();
        };
      }
      let mobileFilterExpanded = filterPanelDisclosure.open;
      filterPanelSummary.setAttribute("aria-expanded", String(mobileFilterExpanded));
      filterPanelSummary.addEventListener("click", (event) => {
        event.preventDefault();
        if (!mobileDisclosureQuery.matches) {
          filterPanelDisclosure.open = true;
          mobileFilterExpanded = true;
          filterPanelSummary.setAttribute("aria-expanded", "true");
          stopDisclosureAnimation(mobileFilterContent);
          return;
        }
        mobileFilterExpanded = !mobileFilterExpanded;
        filterPanelSummary.setAttribute("aria-expanded", String(mobileFilterExpanded));
        if (mobileFilterExpanded && !filterPanelDisclosure.open) {
          mobileFilterContent.style.height = "0px";
          mobileFilterContent.style.overflow = "hidden";
          filterPanelDisclosure.open = true;
        }
        animateDisclosurePanel(mobileFilterContent, mobileFilterExpanded, () => {
          if (!mobileFilterExpanded) filterPanelDisclosure.open = false;
        });
      });
      function keepMobileDisclosuresOpenOnDesktop() {
        if (mobileDisclosureQuery.matches) return;
        stopDisclosureAnimation(mobileFilterContent);
        filterPanelDisclosure.open = true;
        mobileFilterExpanded = true;
        filterPanelSummary.setAttribute("aria-expanded", "true");
      }
      window.addEventListener("resize", keepMobileDisclosuresOpenOnDesktop);
      keepMobileDisclosuresOpenOnDesktop();
      let mobileResultsExpanded = true;
      const resultsMobileToggle = el("resultsMobileToggle");
      const resultsMobileBody = el("resultsMobileBody");
      const resultsActions = el("resultsActions");
      function updateMobileResultsToggle() {
        resultsMobileToggle.setAttribute("aria-expanded", String(mobileResultsExpanded));
        resultsMobileToggle.setAttribute(
          "aria-label",
          mobileResultsExpanded ? "Collapse availability results" : "Expand availability results"
        );
      }
      function syncMobileResultsDisclosure() {
        const showResults = !mobileDisclosureQuery.matches || mobileResultsExpanded;
        stopDisclosureAnimation(resultsMobileBody);
        stopDisclosureAnimation(resultsActions);
        resultsMobileBody.hidden = !showResults;
        resultsActions.hidden = !showResults;
        updateMobileResultsToggle();
      }
      function toggleMobileResultsDisclosure() {
        if (!mobileDisclosureQuery.matches) return;
        mobileResultsExpanded = !mobileResultsExpanded;
        updateMobileResultsToggle();
        if (mobileResultsExpanded) {
          resultsActions.hidden = false;
          animateDisclosureFade(resultsActions, true, () => {});
        } else {
          animateDisclosureFade(resultsActions, false, () => {
            resultsActions.hidden = true;
          });
        }
        if (mobileResultsExpanded && resultsMobileBody.hidden) {
          resultsMobileBody.hidden = false;
          resultsMobileBody.style.height = "0px";
          resultsMobileBody.style.overflow = "hidden";
        }
        animateDisclosurePanel(resultsMobileBody, mobileResultsExpanded, () => {
          resultsMobileBody.hidden = !mobileResultsExpanded;
        });
      }
      document.querySelector(".results-head").addEventListener("click", (event) => {
        if (!mobileDisclosureQuery.matches || !(event.target instanceof Element)) return;
        if (event.target.closest("button, input, select, textarea, a, label, .results-actions")) return;
        toggleMobileResultsDisclosure();
      });
      resultsMobileToggle.addEventListener("click", toggleMobileResultsDisclosure);
      window.addEventListener("resize", syncMobileResultsDisclosure);
      syncMobileResultsDisclosure();
      const filterWidthMin = 240;
      const filterWidthMax = 520;
      const resultsWidthMin = 360;
      let filterWidth = 320;
      const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
      function setFilterWidth(width) {
        const layout = el("mainLayout");
        const resizer = el("filterResizer");
        const availableMax = Math.max(filterWidthMin, Math.min(
          filterWidthMax,
          layout.clientWidth - resultsWidthMin - 30
        ));
        filterWidth = Math.round(Math.max(filterWidthMin, Math.min(availableMax, width)));
        layout.style.setProperty("--filter-width", `${filterWidth}px`);
        const widthRange = Math.max(1, availableMax - filterWidthMin);
        const headingScale = (filterWidth - filterWidthMin) / widthRange;
        layout.style.setProperty("--filter-heading-size", `${(14 + headingScale * 3).toFixed(2)}px`);
        resizer.setAttribute("aria-valuemin", String(filterWidthMin));
        resizer.setAttribute("aria-valuemax", String(availableMax));
        resizer.setAttribute("aria-valuenow", String(filterWidth));
        resizer.setAttribute("aria-valuetext", `${filterWidth} pixels`);
      }

      function resizeFilterFromPointer(event) {
        const left = el("mainLayout").getBoundingClientRect().left;
        setFilterWidth(event.clientX - left);
      }

      function finishFilterResize(event) {
        el("filterResizer").releasePointerCapture(event.pointerId);
        document.body.classList.remove("resizing");
      }

      el("filterResizer").addEventListener("pointerdown", (event) => {
        if (window.matchMedia("(max-width: 820px)").matches) return;
        event.preventDefault();
        el("filterResizer").setPointerCapture(event.pointerId);
        document.body.classList.add("resizing");
        resizeFilterFromPointer(event);
      });
      el("filterResizer").addEventListener("pointermove", (event) => {
        if (el("filterResizer").hasPointerCapture(event.pointerId)) resizeFilterFromPointer(event);
      });
      ["pointerup", "pointercancel"].forEach((eventName) => {
        el("filterResizer").addEventListener(eventName, (event) => {
          if (el("filterResizer").hasPointerCapture(event.pointerId)) finishFilterResize(event);
        });
      });
      el("filterResizer").addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const step = event.shiftKey ? 32 : 12;
        setFilterWidth(filterWidth + (event.key === "ArrowRight" ? step : -step));
      });
      window.addEventListener("resize", () => {
        if (!window.matchMedia("(max-width: 820px)").matches) setFilterWidth(filterWidth);
      });
      if (!window.matchMedia("(max-width: 820px)").matches) setFilterWidth(filterWidth);
      const toMinutes = (time) => {
        const [hour, minute] = time.split(":").map(Number);
        return hour * 60 + minute;
      };
      const toTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
      const prettyTime = (time) => {
        const [hour, minute] = time.split(":").map(Number);
        const suffix = hour >= 12 ? "pm" : "am";
        const displayHour = hour % 12 || 12;
        return `${displayHour}:${String(minute).padStart(2, "0")} ${suffix}`;
      };
      const toast = (message, duration = 2400) => {
        el("toast").textContent = message;
        el("toast").classList.add("show");
        window.clearTimeout(toast.timer);
        toast.timer = window.setTimeout(() => el("toast").classList.remove("show"), duration);
      };
      const showAdminOnlyNotice = () => toast("Only admin can make changes, thank you!");

      function validateMeetings(meetings) {
        if (!Array.isArray(meetings) || meetings.some((meeting) =>
          !meeting ||
          typeof meeting.id !== "string" ||
          typeof meeting.title !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(meeting.date) ||
          !/^\d{2}:\d{2}$/.test(meeting.time) ||
          Number.isNaN(new Date(`${meeting.date}T${meeting.time}:00`).getTime()) ||
          typeof meeting.location !== "string" ||
          !Array.isArray(meeting.agenda) ||
          meeting.agenda.some((item) => !item || typeof item.text !== "string" || typeof item.done !== "boolean") ||
          ("attendees" in meeting && (!Array.isArray(meeting.attendees) || meeting.attendees.some((id) => typeof id !== "string"))) ||
          ("notes" in meeting && typeof meeting.notes !== "string") ||
          ("decisions" in meeting && typeof meeting.decisions !== "string") ||
          ("tasks" in meeting && (!Array.isArray(meeting.tasks) || meeting.tasks.some((item) => !item || typeof item.text !== "string" || typeof item.done !== "boolean"))) ||
          ("reminderOffsets" in meeting && (!Array.isArray(meeting.reminderOffsets) || meeting.reminderOffsets.some((offset) => !meetingReminderOptions.some((option) => option.minutes === offset)))) ||
          ("seriesId" in meeting && typeof meeting.seriesId !== "string") ||
          ("seriesFrequency" in meeting && !["weekly", "monthly"].includes(meeting.seriesFrequency)) ||
          ("seriesEnd" in meeting && !/^\d{4}-\d{2}-\d{2}$/.test(meeting.seriesEnd))
        )) {
          throw new Error("Saved meetings have an invalid format.");
        }
        return meetings.map((meeting) => ({
          ...meeting,
          attendees: meeting.attendees || [],
          notes: meeting.notes || "",
          decisions: meeting.decisions || "",
          tasks: meeting.tasks || [],
          reminderOffsets: meeting.reminderOffsets || [1440, 0]
        }));
      }

      function readMeetings() {
        return validateMeetings(JSON.parse(localStorage.getItem("timetable-meetings") || "[]"));
      }

      function updateMeetingCountBadge(meetings) {
        const badge = el("meetingCountBadge");
        const meetingCount = Array.isArray(meetings) ? meetings.length : 0;
        badge.textContent = String(meetingCount);
        badge.hidden = meetingCount === 0;
        badge.setAttribute("aria-label", `${meetingCount} meeting${meetingCount === 1 ? "" : "s"}`);
        el("meetingsButton").setAttribute(
          "aria-label",
          `Meetings${meetingCount ? `, ${meetingCount} meeting${meetingCount === 1 ? "" : "s"}` : ""}`
        );
      }

      function meetingDateLabel(dateValue) {
        const [year, month, day] = dateValue.split("-").map(Number);
        return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(year, month - 1, day));
      }

      function localDateValue(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
      }

      function meetingDateFilters() {
        const todayDate = new Date();
        todayDate.setHours(0, 0, 0, 0);
        const tomorrowDate = new Date(todayDate);
        tomorrowDate.setDate(tomorrowDate.getDate() + 1);
        const nextMondayDate = new Date(todayDate);
        const daysUntilNextMonday = ((8 - todayDate.getDay()) % 7) || 7;
        nextMondayDate.setDate(nextMondayDate.getDate() + daysUntilNextMonday);
        const today = localDateValue(todayDate);
        const tomorrow = localDateValue(tomorrowDate);
        const nextMonday = localDateValue(nextMondayDate);
        return [
          { id: "all", label: "All", matches: () => true },
          { id: "today", label: "Today", matches: (meeting) => meeting.date === today },
          { id: "tomorrow", label: "Tomorrow", matches: (meeting) => meeting.date === tomorrow },
          { id: "week", label: "This week", matches: (meeting) => meeting.date >= today && meeting.date < nextMonday },
          { id: "upcoming", label: "Upcoming", matches: (meeting) => meeting.date > today },
          { id: "past", label: "Past", matches: (meeting) => meeting.date < today }
        ];
      }

      function meetingTimeRange(startTime) {
        const endMinutes = toMinutes(startTime) + meetingDurationMinutes;
        const endTime = toTime(endMinutes % (24 * 60));
        return `${prettyTime(startTime)} – ${prettyTime(endTime)}${endMinutes >= 24 * 60 ? " (next day)" : ""}`;
      }

      function meetingDay(dateValue) {
        const [year, month, day] = dateValue.split("-").map(Number);
        return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(year, month - 1, day).getDay()];
      }

      function attendeeClassConflicts(attendeeIds, dateValue, time) {
        if (!attendeeIds.length || !dateValue || !time) return [];
        const day = meetingDay(dateValue);
        const start = toMinutes(time);
        const end = start + meetingDurationMinutes;
        return attendeeIds.flatMap((id) => {
          const classes = state.rows.filter((row) =>
            row.id === id && row.day === day &&
            toMinutes(row.start) < end && toMinutes(row.end) > start
          );
          const person = state.people.find((item) => item.id === id);
          return classes.length ? [{ name: person ? person.name : id, classes }] : [];
        });
      }

      function attendeeClassIntervals(attendeeIds, dateValue) {
        if (!attendeeIds.length || !dateValue) return [];
        const selected = new Set(attendeeIds);
        const day = meetingDay(dateValue);
        return state.rows
          .filter((row) => selected.has(row.id) && row.day === day)
          .map((row) => ({ start: toMinutes(row.start), end: toMinutes(row.end) }));
      }

      function attendeeMeetingConflicts(attendeeIds, dateValue, time, meetings, excludeMeetingId = "") {
        if (!attendeeIds.length) return [];
        const start = toMinutes(time);
        const end = start + meetingDurationMinutes;
        const selected = new Set(attendeeIds);
        return meetings.filter((meeting) =>
          meeting.id !== excludeMeetingId &&
          meeting.date === dateValue &&
          toMinutes(meeting.time) < end &&
          toMinutes(meeting.time) + meetingDurationMinutes > start &&
          meeting.attendees.some((id) => selected.has(id))
        );
      }

      function roomMeetingConflict(room, dateValue, time, meetings, excludeMeetingId = "") {
        const start = toMinutes(time);
        const end = start + meetingDurationMinutes;
        return meetings.some((meeting) =>
          meeting.id !== excludeMeetingId &&
          meeting.date === dateValue &&
          meeting.location === room &&
          toMinutes(meeting.time) < end &&
          toMinutes(meeting.time) + meetingDurationMinutes > start
        );
      }

      function freeMeetingStartTimes(room, dateValue, attendeeIds = [], meetings = [], excludeMeetingId = "", attendeeClasses = null) {
        if (!room || !dateValue) return [];
        const day = meetingDay(dateValue);
        const roomClasses = state.rows.filter((row) => row.room === room && row.day === day);
        const attendeeIntervals = attendeeClasses || attendeeClassIntervals(attendeeIds, dateValue);
        const firstStart = toMinutes("08:00");
        const lastEnd = toMinutes("21:00");
        const startTimes = [];
        for (let start = firstStart; start + meetingDurationMinutes <= lastEnd; start += 30) {
          const end = start + meetingDurationMinutes;
          const conflictsWithClass = roomClasses.some((row) =>
            toMinutes(row.start) < end && toMinutes(row.end) > start
          );
          const time = toTime(start);
          const attendeeHasClass = attendeeIntervals.some((row) => row.start < end && row.end > start);
          const attendeeHasMeeting = attendeeMeetingConflicts(attendeeIds, dateValue, time, meetings, excludeMeetingId).length > 0;
          const roomHasMeeting = roomMeetingConflict(room, dateValue, time, meetings, excludeMeetingId);
          if (!conflictsWithClass && !attendeeHasClass && !attendeeHasMeeting && !roomHasMeeting) startTimes.push(time);
        }
        return startTimes;
      }

      function updateMeetingAvailability(preferredRoom, preferredTime) {
        const roomSelect = el("meetingRoom");
        const timeSelect = el("meetingTime");
        const customTime = el("meetingCustomTime");
        const timePicker = el("meetingTimePicker");
        const dateValue = el("meetingDate").value;
        const selectedRoomBeforeUpdate = preferredRoom === undefined ? roomSelect.value : preferredRoom;
        const selectedTimeBeforeUpdate = preferredTime === undefined
          ? (selectedRoomBeforeUpdate === otherMeetingLocationValue ? customTime.value : timeSelect.value)
          : preferredTime;
        const meetings = readMeetings();
        const attendeeIds = [...draftMeetingAttendeeIds];
        const attendeeClasses = attendeeClassIntervals(attendeeIds, dateValue);
        const rooms = dateValue
          ? roomOptions().map((room) => ({
            name: room.name,
            times: freeMeetingStartTimes(room.name, dateValue, attendeeIds, meetings, editingMeetingId, attendeeClasses)
          })).filter((room) => room.times.length)
          : [];
        const roomPlaceholder = !dateValue
          ? "Choose date"
          : rooms.length
          ? "Choose room"
          : "No rooms free";
        roomSelect.innerHTML = `
          <option value="">${roomPlaceholder}</option>
          ${rooms.map((room) => `<option value="${esc(room.name)}">${esc(room.name)}</option>`).join("")}
          <option value="${otherMeetingLocationValue}">Online / other location</option>
        `;
        const selectedRoom = selectedRoomBeforeUpdate === otherMeetingLocationValue ||
          rooms.some((room) => room.name === selectedRoomBeforeUpdate)
          ? selectedRoomBeforeUpdate
          : "";
        roomSelect.value = selectedRoom;
        syncMeetingSelectPicker("meetingRoom");

        const useCustomLocation = selectedRoom === otherMeetingLocationValue;
        el("meetingCustomLocationField").hidden = !useCustomLocation;
        el("meetingTimeLabel").htmlFor = useCustomLocation ? "meetingCustomTime" : "meetingTimeTrigger";
        customTime.hidden = !useCustomLocation;
        customTime.disabled = !useCustomLocation;
        customTime.required = useCustomLocation;
        timePicker.hidden = useCustomLocation;
        timeSelect.disabled = useCustomLocation || !selectedRoom;
        timeSelect.required = false;

        if (useCustomLocation) {
          customTime.value = selectedTimeBeforeUpdate;
          timeSelect.innerHTML = `<option value="">Campus room only</option>`;
          syncMeetingSelectPicker("meetingTime");
          return;
        }

        customTime.value = selectedTimeBeforeUpdate;
        if (!selectedRoom) {
          timeSelect.innerHTML = `<option value="">${dateValue ? "Choose room" : "Choose date"}</option>`;
          syncMeetingSelectPicker("meetingTime");
          return;
        }

        const selectedRoomOptions = rooms.find((room) => room.name === selectedRoom);
        if (!selectedRoomOptions) {
          timeSelect.innerHTML = `<option value="">No free times</option>`;
          syncMeetingSelectPicker("meetingTime");
          return;
        }
        const availableTimes = selectedRoomOptions.times;
        timeSelect.innerHTML = `
          <option value="">Choose time</option>
          ${availableTimes.map((time) => {
            const endTime = toTime(toMinutes(time) + meetingDurationMinutes);
            return `<option value="${time}">${prettyTime(time)} – ${prettyTime(endTime)}</option>`;
          }).join("")}
        `;
        timeSelect.value = availableTimes.includes(selectedTimeBeforeUpdate) ? selectedTimeBeforeUpdate : "";
        syncMeetingSelectPicker("meetingTime");
      }

      function renderAgendaDraft() {
        el("meetingAgendaDraft").innerHTML = draftMeetingAgenda.length
          ? draftMeetingAgenda.map((item, index) => `
              <li class="meeting-agenda-item ${item.done ? "completed" : ""}">
                <label><input type="checkbox" data-draft-agenda-index="${index}" ${item.done ? "checked" : ""}><span class="meeting-agenda-number">${index + 1}</span><span>${esc(item.text)}</span></label>
                <button class="button meeting-agenda-remove" type="button" data-remove-draft-agenda="${index}" aria-label="Remove agenda item: ${esc(item.text)}">Remove</button>
              </li>
            `).join("")
          : `<li class="meeting-list-empty">No agenda items added yet.</li>`;
      }

      function renderMeetingAttendees() {
        const queries = el("meetingAttendeeSearch").value
          .split(",")
          .map((query) => query.trim().toLowerCase())
          .filter(Boolean);
        const matchesSearch = (value) => !queries.length ||
          queries.some((query) => value.toLowerCase().includes(query));
        const groupMemberIds = el("meetingSavedGroup").value ? draftMeetingAttendeeIds : new Set();
        const people = state.people.filter((person) =>
          matchesSearch(`${person.name} ${person.department}`)
        );
        const orderedPeople = [
          ...people.filter((person) => groupMemberIds.has(person.id)),
          ...people.filter((person) => !groupMemberIds.has(person.id))
        ];
        const knownIds = new Set(state.people.map((person) => person.id));
        const missingSelectedIds = [...draftMeetingAttendeeIds].filter((id) =>
          !knownIds.has(id) && matchesSearch(id)
        );
        const orderedMissingSelectedIds = [
          ...missingSelectedIds.filter((id) => groupMemberIds.has(id)),
          ...missingSelectedIds.filter((id) => !groupMemberIds.has(id))
        ];
        el("meetingAttendeeList").innerHTML = orderedPeople.length || orderedMissingSelectedIds.length
          ? `${orderedPeople.map((person) => {
            const hasSchedule = state.rows.some((row) => row.id === person.id);
            return `
              <label class="meeting-attendee-option">
                <input type="checkbox" data-meeting-attendee="${esc(person.id)}" ${draftMeetingAttendeeIds.has(person.id) ? "checked" : ""}>
                <span>${esc(person.name)} <small>${esc(person.department)}${hasSchedule ? "" : " · Schedule unavailable"}</small></span>
              </label>
            `;
          }).join("")}${orderedMissingSelectedIds.map((id) => `
            <label class="meeting-attendee-option">
              <input type="checkbox" data-meeting-attendee="${esc(id)}" checked>
              <span>${esc(id)} <small>Faculty no longer in timetable</small></span>
            </label>
          `).join("")}`
          : `<p class="meeting-list-empty">No faculty match this search.</p>`;
        const selected = [...draftMeetingAttendeeIds];
        const unavailable = selected.filter((id) => !state.rows.some((row) => row.id === id));
        el("clearMeetingAttendees").disabled = selected.length === 0;
        el("meetingAttendeeHint").textContent = selected.length
          ? `${selected.length} attendee${selected.length === 1 ? "" : "s"} selected. Class and existing meeting conflicts are excluded from room times.${unavailable.length ? ` Timetable unavailable for ${unavailable.map((id) => state.people.find((person) => person.id === id)?.name || id).join(", ")}.` : ""}`
          : "Choose faculty to find times when everyone is free.";
      }

      function renderMeetingSavedGroups() {
        const select = el("meetingSavedGroup");
        try {
          const groups = readSavedGroups();
          select.innerHTML = groups.length
            ? `<option value="">Choose group</option>${groups.map((group, index) =>
              `<option value="${index}">${esc(group.name)} (${group.ids.length})</option>`
            ).join("")}`
            : `<option value="">No groups</option>`;
          select.disabled = !groups.length;
          renderMeetingSavedGroupPicker(groups, "No groups yet");
        } catch (error) {
          console.error("Could not read saved groups for meeting planner", error);
          select.innerHTML = `<option value="">Groups unavailable</option>`;
          select.disabled = true;
          renderMeetingSavedGroupPicker([], "Groups unavailable");
          toast(error.message || "Could not load saved groups.");
        }
      }

      function renderMeetingSavedGroupPicker(groups, emptyMessage) {
        const select = el("meetingSavedGroup");
        const menu = el("meetingSavedGroupOptions");
        select.disabled = !groups.length;

        menu.innerHTML = groups.length
          ? `
              <div class="meeting-group-picker-menu-heading">
                <span>Your saved groups</span>
                <span class="meeting-group-picker-total">${groups.length} ${groups.length === 1 ? "group" : "groups"}</span>
              </div>
              <div class="meeting-group-picker-options" id="meetingSavedGroupListbox" role="listbox" aria-labelledby="meetingSavedGroupLabel">
                ${groups.map((group, index) => {
                  return `
                    <button class="meeting-group-picker-option" type="button" role="option"
                      aria-selected="false" tabindex="-1" data-group-option="${index}" data-member-count="${group.ids.length}">
                      <span class="meeting-group-picker-option-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"></circle><path d="M3.5 19a5.5 5.5 0 0 1 11 0"></path><path d="M16 5.5a3 3 0 0 1 0 5.8M17 14a5 5 0 0 1 3.5 4.7"></path></svg>
                      </span>
                      <span class="meeting-group-picker-option-copy">
                        <strong>${esc(group.name)}</strong>
                        <span>${group.ids.length} faculty member${group.ids.length === 1 ? "" : "s"}</span>
                      </span>
                      <span class="meeting-group-picker-option-check" aria-hidden="true"></span>
                    </button>
                  `;
                }).join("")}
              </div>
            `
          : `
              <div class="meeting-group-picker-options" id="meetingSavedGroupListbox" role="listbox" aria-labelledby="meetingSavedGroupLabel"></div>
              <p class="meeting-group-picker-empty">${esc(emptyMessage)}</p>
            `;
        syncMeetingSavedGroupPicker();
      }

      function syncMeetingSavedGroupPicker() {
        const select = el("meetingSavedGroup");
        const trigger = el("meetingSavedGroupTrigger");
        const options = [...el("meetingSavedGroupOptions").querySelectorAll("[data-group-option]")];
        const selected = options.find((option) => option.dataset.groupOption === select.value);
        options.forEach((option) => {
          option.setAttribute("aria-selected", String(option === selected));
        });

        trigger.disabled = select.disabled;
        el("meetingSavedGroupValue").textContent = selected
          ? selected.querySelector("strong").textContent
          : options.length ? "Choose a group" : (el("meetingSavedGroupOptions").querySelector(".meeting-group-picker-empty")?.textContent || "No groups yet");
        el("meetingSavedGroupCount").textContent = selected
          ? `${selected.dataset.memberCount} faculty member${selected.dataset.memberCount === "1" ? "" : "s"}`
          : options.length ? "Select a group to add its faculty"
          : select.disabled && el("meetingSavedGroupOptions").textContent.indexOf("unavailable") !== -1
          ? "Please try again later"
          : "Save a faculty group to use it here";
      }

      function setMeetingSavedGroupMenuOpen(isOpen, focusOption) {
        const trigger = el("meetingSavedGroupTrigger");
        const menu = el("meetingSavedGroupOptions");
        if (trigger.disabled) return;

        menu.hidden = !isOpen;
        trigger.setAttribute("aria-expanded", String(isOpen));
        if (isOpen && focusOption) {
          const options = [...menu.querySelectorAll("[data-group-option]")];
          const selected = options.find((option) => option.getAttribute("aria-selected") === "true");
          (selected || options[0])?.focus();
        }
      }

      function syncMeetingSelectPicker(selectId) {
        const select = el(selectId);
        const trigger = el(`${selectId}Trigger`);
        const options = el(`${selectId}Listbox`);
        const count = el(`${selectId}Count`);
        const menu = el(`${selectId}Options`);
        const icon = trigger.querySelector(".meeting-compact-picker-icon").innerHTML;
        const availableOptions = [...select.options]
          .map((option, index) => ({ option, index }))
          .filter(({ option }) => option.value !== "");
        const selectedOption = select.options[select.selectedIndex];

        trigger.disabled = select.disabled;
        el(`${selectId}Value`).textContent = selectedOption ? selectedOption.textContent : "";
        count.textContent = `${availableOptions.length} ${availableOptions.length === 1 ? "option" : "options"}`;
        options.innerHTML = availableOptions.length
          ? availableOptions.map(({ option, index }) => `
              <button class="meeting-compact-picker-option" type="button" role="option"
                aria-selected="${option.selected}" tabindex="-1" data-meeting-picker-option="${index}">
                <span class="meeting-compact-picker-option-icon" aria-hidden="true">${icon}</span>
                <span class="meeting-compact-picker-option-label">${esc(option.textContent)}</span>
                <span class="meeting-compact-picker-option-check" aria-hidden="true"></span>
              </button>
            `).join("")
          : `<div class="meeting-compact-picker-empty" role="option" aria-disabled="true">${esc(selectedOption ? selectedOption.textContent : "No options available")}</div>`;

        if (select.disabled) setMeetingSelectMenuOpen(selectId, false, false);
        if (menu.hidden) trigger.setAttribute("aria-expanded", "false");
      }

      function setMeetingSelectMenuOpen(selectId, isOpen, focusOption) {
        const select = el(selectId);
        const trigger = el(`${selectId}Trigger`);
        const menu = el(`${selectId}Options`);
        if (isOpen && select.disabled) return;

        menu.hidden = !isOpen;
        trigger.setAttribute("aria-expanded", String(isOpen));
        if (isOpen && focusOption) {
          const options = [...el(`${selectId}Listbox`).querySelectorAll("[data-meeting-picker-option]")];
          const selected = options.find((option) => option.getAttribute("aria-selected") === "true");
          (selected || options[0])?.focus();
        }
      }

      function renderMeetingTasksDraft() {
        el("meetingTaskDraft").innerHTML = draftMeetingTasks.length
          ? draftMeetingTasks.map((task, index) => `
              <li class="meeting-agenda-item ${task.done ? "completed" : ""}">
                <label><input type="checkbox" data-draft-task-index="${index}" ${task.done ? "checked" : ""}><span class="meeting-agenda-number">${index + 1}</span><span>${esc(task.text)}</span></label>
                <button class="button meeting-agenda-remove" type="button" data-remove-draft-task="${index}" aria-label="Remove follow-up task: ${esc(task.text)}">Remove</button>
              </li>
            `).join("")
          : `<li class="meeting-list-empty">No follow-up tasks added yet.</li>`;
      }

      function updateMeetingRecurrenceFields() {
        const isRecurring = !editingMeetingId && el("meetingRecurrence").value !== "none";
        el("meetingRecurrenceEndField").hidden = !isRecurring;
        el("meetingRecurrenceEnd").disabled = !isRecurring || Boolean(editingMeetingId);
        el("meetingRecurrenceEnd").required = isRecurring && !editingMeetingId;
        el("meetingRecurrence").disabled = Boolean(editingMeetingId);
        el("meetingRecurrenceField").hidden = false;
        syncMeetingSelectPicker("meetingRecurrence");
      }

      function updateRecurrenceEndMinimum() {
        const startDate = el("meetingDate").value;
        el("meetingRecurrenceEnd").min = startDate;
        if (el("meetingRecurrenceEnd").value && el("meetingRecurrenceEnd").value < startDate) {
          el("meetingRecurrenceEnd").value = "";
        }
      }

      function selectedReminderOffsets() {
        return [...document.querySelectorAll("[data-meeting-reminder]:checked")]
          .map((input) => Number(input.value))
          .sort((a, b) => b - a);
      }

      function setReminderOffsets(offsets) {
        document.querySelectorAll("[data-meeting-reminder]").forEach((input) => {
          input.checked = offsets.includes(Number(input.value));
        });
      }

      function renderMeetingNotificationButton() {
        const button = el("enableMeetingNotifications");
        button.hidden = false;
        if (!("Notification" in window)) {
          button.textContent = "Browser notifications unavailable";
          button.disabled = true;
        } else if (Notification.permission === "granted") {
          button.hidden = true;
          button.disabled = true;
        } else if (Notification.permission === "denied") {
          button.textContent = "Notifications blocked in browser";
          button.disabled = true;
        } else {
          button.textContent = "Enable browser notifications";
          button.disabled = false;
        }
      }

      function setMeetingScreen(view) {
        activeMeetingView = view;
        el("meetingListView").hidden = view !== "list";
        el("meetingScreenToolbar").hidden = view === "form";
        el("meetingForm").hidden = view !== "form";
        el("createMeetingButton").hidden = view !== "list";
        el("meetingScreenHeading").textContent = view === "form"
          ? (editingMeetingId ? "Edit meeting" : "Create a meeting")
          : "Scheduled meetings";
      }

      function renderMeetingDetails(meeting) {
        const attendeeNames = meeting.attendees.map((id) =>
          state.people.find((person) => person.id === id)?.name || id
        );
        const seriesLabel = meeting.seriesFrequency
          ? `${meeting.seriesFrequency === "weekly" ? "Weekly" : "Monthly"} series occurrence`
          : "";
        return `
          <div class="meeting-card-details" id="meeting-details-${esc(meeting.id)}" ${activeMeetingId === meeting.id ? "" : "hidden"}>
            <div class="meeting-card-facts">
              <p><strong>Date</strong><span>${esc(meetingDateLabel(meeting.date))}</span></p>
              <p><strong>Time</strong><span>${esc(meetingTimeRange(meeting.time))}</span></p>
              <p><strong>Location</strong><span>${meeting.location ? esc(meeting.location) : "Not specified"}</span></p>
              <p><strong>Attendees</strong><span>${attendeeNames.length ? attendeeNames.map(esc).join(", ") : "None selected"}</span></p>
              ${seriesLabel ? `<p><strong>Repeat</strong><span>${esc(seriesLabel)}</span></p>` : ""}
            </div>
            <section class="meeting-detail-agenda-section" aria-label="Meeting agenda">
              <h4>Agenda</h4>
              ${meeting.agenda.length
                ? `<ul class="meeting-agenda-draft">${meeting.agenda.map((item, index) => `
              <li class="meeting-agenda-item ${item.done ? "completed" : ""}">
                  <label><input type="checkbox" data-meeting-agenda-id="${esc(meeting.id)}" data-meeting-agenda-index="${index}" ${item.done ? "checked" : ""}><span class="meeting-agenda-number">${index + 1}</span><span>${esc(item.text)}</span></label>
              </li>
            `).join("")}</ul>`
                : `<p class="meeting-list-empty">No agenda items have been added to this meeting.</p>`}
            </section>
            ${meeting.notes ? `<section class="meeting-detail-text"><h4>Notes</h4><p>${esc(meeting.notes)}</p></section>` : ""}
            ${meeting.decisions ? `<section class="meeting-detail-text"><h4>Decisions</h4><p>${esc(meeting.decisions)}</p></section>` : ""}
            <section class="meeting-detail-agenda-section" aria-label="Follow-up tasks">
              <h4>Follow-up tasks</h4>
              ${meeting.tasks.length
                ? `<ul class="meeting-agenda-draft">${meeting.tasks.map((task, index) => `
              <li class="meeting-agenda-item ${task.done ? "completed" : ""}">
                  <label><input type="checkbox" data-meeting-task-id="${esc(meeting.id)}" data-meeting-task-index="${index}" ${task.done ? "checked" : ""}><span class="meeting-agenda-number">${index + 1}</span><span>${esc(task.text)}</span></label>
              </li>
            `).join("")}</ul>`
                : `<p class="meeting-list-empty">No follow-up tasks have been added.</p>`}
            </section>
            <div class="meeting-detail-actions">
              <button class="button" type="button" data-edit-meeting="${esc(meeting.id)}">Edit meeting</button>
              <button class="button" type="button" data-delete-meeting="${esc(meeting.id)}">Delete meeting</button>
            </div>
          </div>
        `;
      }

      function renderMeetings() {
        let meetings;
        try {
          meetings = readMeetings();
        } catch (error) {
          console.error("Could not read saved meetings", error);
          updateMeetingCountBadge([]);
          renderMeetingFilters([]);
          el("meetingList").innerHTML = `<p class="meeting-list-empty">Saved meetings could not be loaded.</p>`;
          setMeetingScreen("list");
          renderMeetingNotificationButton();
          return;
        }
        updateMeetingCountBadge(meetings);
        meetings.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
        const selectedFilter = renderMeetingFilters(meetings);
        const searchQuery = el("meetingSearchInput").value.trim().toLowerCase();
        const filteredMeetings = meetings.filter((meeting) =>
          selectedFilter.matches(meeting) && meetingMatchesSearch(meeting, searchQuery)
        );
        el("meetingList").innerHTML = filteredMeetings.length
          ? filteredMeetings.map((meeting, index) => {
            const expanded = activeMeetingId === meeting.id;
            const completedAgenda = meeting.agenda.filter((item) => item.done).length;
            const completedTasks = meeting.tasks.filter((item) => item.done).length;
            return `
              <article class="meeting-card ${expanded ? "expanded" : ""}">
                <button class="meeting-card-toggle" type="button" data-toggle-meeting="${esc(meeting.id)}" aria-expanded="${expanded}" aria-controls="meeting-details-${esc(meeting.id)}">
                  <span class="meeting-card-header"><strong><span class="meeting-card-number">${index + 1}</span><span class="meeting-card-title">${esc(meeting.title)}</span></strong><span>${expanded ? "Hide details" : "View details"}</span></span>
                  <span class="meeting-card-meta">${esc(meetingDateLabel(meeting.date))} · ${esc(meetingTimeRange(meeting.time))}</span>
                  <span class="meeting-card-progress">${completedAgenda} of ${meeting.agenda.length} agenda items · ${completedTasks} of ${meeting.tasks.length} follow-up tasks complete</span>
                </button>
                ${renderMeetingDetails(meeting)}
              </article>
            `;
          }).join("")
          : meetings.length
          ? `<p class="meeting-list-empty">${searchQuery
            ? "No meetings match your search and selected date filter."
            : "No meetings match this date filter."}</p>`
          : `<p class="meeting-list-empty">No meetings scheduled yet. Select “Create Meeting” to plan one.</p>`;
        renderMeetingNotificationButton();
      }

      function meetingMatchesSearch(meeting, query) {
        if (!query) return true;
        const attendeeNames = meeting.attendees.map((id) =>
          state.people.find((person) => person.id === id)?.name || id
        );
        const searchableText = [
          meeting.title,
          meeting.location,
          meeting.date,
          meetingDateLabel(meeting.date),
          meetingTimeRange(meeting.time),
          ...attendeeNames
        ].join(" ").toLowerCase();
        return searchableText.includes(query);
      }

      function renderMeetingFilters(meetings) {
        const filters = meetingDateFilters();
        const selectedFilter = filters.find((filter) => filter.id === activeMeetingFilter) || filters[0];
        activeMeetingFilter = selectedFilter.id;
        el("meetingFilters").innerHTML = filters.map((filter) => {
          const count = meetings.filter(filter.matches).length;
          return `
            <button class="meeting-filter-chip ${filter.id === activeMeetingFilter ? "active" : ""}" type="button"
              data-meeting-filter="${filter.id}" aria-pressed="${filter.id === activeMeetingFilter}"
              aria-label="${filter.label}, ${count} meeting${count === 1 ? "" : "s"}">
              ${filter.label}<span class="meeting-filter-chip-count">${count}</span>
            </button>
          `;
        }).join("");
        return selectedFilter;
      }

      function resetMeetingForm(returnView = "list") {
        el("meetingForm").reset();
        draftMeetingAgenda = [];
        draftMeetingTasks = [];
        draftMeetingAttendeeIds = new Set();
        editingMeetingId = "";
        el("meetingForm").querySelectorAll("details.meeting-collapsible").forEach((section) => {
          section.open = false;
        });
        el("meetingFormHeading").textContent = "Create a meeting";
        el("saveMeetingButton").textContent = "Save meeting";
        el("cancelMeetingEdit").textContent = "Cancel";
        setReminderOffsets([1440, 0]);
        renderMeetingSavedGroups();
        renderMeetingAttendees();
        updateMeetingAvailability();
        updateMeetingRecurrenceFields();
        updateRecurrenceEndMinimum();
        renderAgendaDraft();
        renderMeetingTasksDraft();
        setMeetingScreen(returnView);
      }

      function editMeeting(meetingId) {
        const meeting = readMeetings().find((item) => item.id === meetingId);
        if (!meeting) throw new Error("That meeting could not be found.");
        el("meetingForm").reset();
        el("meetingForm").querySelectorAll("details.meeting-collapsible").forEach((section) => {
          section.open = false;
        });
        renderMeetingSavedGroups();
        editingMeetingId = meeting.id;
        activeMeetingId = meeting.id;
        draftMeetingAttendeeIds = new Set(meeting.attendees);
        el("meetingTitle").value = meeting.title;
        el("meetingDate").value = meeting.date;
        el("meetingNotes").value = meeting.notes;
        el("meetingDecisions").value = meeting.decisions;
        el("meetingRecurrence").value = meeting.seriesFrequency || "none";
        const isScheduledRoom = roomOptions().some((room) => room.name === meeting.location);
        renderMeetingAttendees();
        updateMeetingAvailability(isScheduledRoom ? meeting.location : otherMeetingLocationValue, meeting.time);
        el("meetingLocation").value = isScheduledRoom ? "" : meeting.location;
        draftMeetingAgenda = meeting.agenda.map((item) => ({ ...item }));
        draftMeetingTasks = meeting.tasks.map((item) => ({ ...item }));
        setReminderOffsets(meeting.reminderOffsets);
        el("meetingFormHeading").textContent = "Edit meeting";
        el("saveMeetingButton").textContent = "Save changes";
        el("cancelMeetingEdit").textContent = "Cancel edit";
        updateMeetingRecurrenceFields();
        updateRecurrenceEndMinimum();
        renderAgendaDraft();
        renderMeetingTasksDraft();
        setMeetingScreen("form");
        el("meetingTitle").focus();
      }

      function deleteMeeting(meetingId) {
        const meetings = readMeetings();
        const meeting = meetings.find((item) => item.id === meetingId);
        if (!meeting) throw new Error("That meeting could not be found.");
        const seriesNotice = meeting.seriesFrequency
          ? " This deletes only this occurrence; other meetings in the series will remain."
          : "";
        if (!window.confirm(`Delete the meeting "${meeting.title}"?${seriesNotice}`)) return;
        localStorage.setItem("timetable-meetings", JSON.stringify(meetings.filter((item) => item.id !== meeting.id)));
        activeMeetingId = "";
        setMeetingScreen("list");
        renderMeetings();
        toast("Meeting deleted.");
      }

      function localDateKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      }

      function recurrenceDates(startValue, frequency, endValue) {
        const dates = [startValue];
        if (frequency === "none") return dates;
        if (!endValue || endValue < startValue) throw new Error("Choose a valid repeat-until date.");
        const [year, month, day] = startValue.split("-").map(Number);
        let next = new Date(year, month - 1, day);
        const [endYear, endMonth, endDay] = endValue.split("-").map(Number);
        const end = new Date(endYear, endMonth - 1, endDay);
        while (true) {
          if (frequency === "weekly") {
            next = new Date(next.getFullYear(), next.getMonth(), next.getDate() + 7);
          } else {
            const originalDay = day;
            const nextMonthStart = new Date(next.getFullYear(), next.getMonth() + 1, 1);
            const lastDayOfNextMonth = new Date(nextMonthStart.getFullYear(), nextMonthStart.getMonth() + 1, 0).getDate();
            next = new Date(nextMonthStart.getFullYear(), nextMonthStart.getMonth(), Math.min(originalDay, lastDayOfNextMonth));
          }
          if (next > end) break;
          dates.push(localDateKey(next));
          if (dates.length > 52) throw new Error("A recurring series can contain up to 52 meetings.");
        }
        if (dates.length < 2) throw new Error("Choose a repeat-until date that includes at least one additional meeting.");
        return dates;
      }

      function notifyMeeting(title, body, tag) {
        if ("Notification" in window && Notification.permission === "granted") {
          try {
            if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
              return navigator.serviceWorker.ready.then((registration) =>
                registration.showNotification(title, { body, tag })
              ).then(() => true).catch((error) => {
                console.error("Could not show service-worker meeting notification", error);
                return false;
              });
            }
            const notification = new Notification(title, { body, tag });
            notification.onclick = () => window.focus();
            return Promise.resolve(true);
          } catch (error) {
            console.error("Could not show browser meeting notification", error);
          }
        }
        return Promise.resolve(false);
      }

      let reminderCheckRunning = false;
      async function checkMeetingReminders() {
        if (reminderCheckRunning) return;
        reminderCheckRunning = true;
        try {
          const meetings = readMeetings();
          if (!meetings.length) return;
          const reminders = JSON.parse(localStorage.getItem("timetable-meeting-reminders") || "{}");
          if (!reminders || typeof reminders !== "object" || Array.isArray(reminders)) {
            throw new Error("Meeting reminder history has an invalid format.");
          }
          const now = new Date();
          const dueReminders = [];
          meetings.forEach((meeting) => {
            const eventTime = new Date(`${meeting.date}T${meeting.time}:00`);
            const minutesUntilMeeting = (eventTime.getTime() - now.getTime()) / 60_000;
            meeting.reminderOffsets.forEach((offset) => {
              const reminderKey = `${meeting.id}:${meeting.date}:${offset}`;
              if (reminders[reminderKey] || minutesUntilMeeting > offset || minutesUntilMeeting <= offset - reminderGraceMinutes) return;
              if (document.hidden && (!("Notification" in window) || Notification.permission !== "granted")) return;
              const agenda = meeting.agenda.length
                ? meeting.agenda.map((item) => `${item.done ? "✓ " : ""}${item.text}`).join(" · ")
                : "No agenda items added.";
              reminders[reminderKey] = true;
              dueReminders.push({
                title: `Meeting reminder · ${meetingReminderOptions.find((option) => option.minutes === offset).label}`,
                body: `${meeting.title} · ${meetingDateLabel(meeting.date)} at ${meetingTimeRange(meeting.time)}${meeting.location ? ` · ${meeting.location}` : ""}\nAgenda: ${agenda}`,
                tag: `meeting-${reminderKey}`
              });
            });
          });
          if (!dueReminders.length) return;
          localStorage.setItem("timetable-meeting-reminders", JSON.stringify(reminders));
          const inPageReminders = [];
          for (const reminder of dueReminders) {
            if (!await notifyMeeting(reminder.title, reminder.body, reminder.tag)) inPageReminders.push(reminder);
          }
          if (inPageReminders.length) {
            toast(inPageReminders.map((reminder) => `${reminder.title}: ${reminder.body}`).join("\n\n"), 12000);
          }
        } catch (error) {
          console.error("Could not check meeting reminders", error);
          toast("Meeting reminders could not be checked.");
        } finally {
          reminderCheckRunning = false;
        }
      }

      function saveTimetableSnapshot() {
        try {
          localStorage.setItem("timetable-user-schedule", JSON.stringify({
            rows: state.rows,
            people: state.people,
            dataLabel: state.dataLabel,
            manualEntryCount: state.manualEntryCount
          }));
          return true;
        } catch (error) {
          console.error("Could not save timetable changes", error);
          return false;
        }
      }

      function validateTimetableSnapshot(snapshot) {
        const validRows = snapshot && Array.isArray(snapshot.rows) && snapshot.rows.every((row) =>
          row && row.id && row.name && row.department && days.includes(row.day) && row.start && row.end && row.course && row.room
        );
        const validPeople = snapshot && Array.isArray(snapshot.people) && snapshot.people.every((person) =>
          person && person.id && person.name && person.department
        );
        if (!validRows || !validPeople || typeof snapshot.dataLabel !== "string") {
          throw new Error("Saved timetable data has an invalid format.");
        }
        return {
          rows: snapshot.rows,
          people: snapshot.people,
          dataLabel: snapshot.dataLabel,
          manualEntryCount: Number.isInteger(snapshot.manualEntryCount) ? snapshot.manualEntryCount : 0
        };
      }

      function restoreTimetableSnapshot() {
        try {
          const stored = localStorage.getItem("timetable-user-schedule");
          if (!stored) return;
          const snapshot = validateTimetableSnapshot(JSON.parse(stored));
          applyTimetableSnapshot(snapshot);
        } catch (error) {
          console.error("Could not restore timetable changes", error);
          toast("Saved timetable data could not be loaded. Import the Excel file again.");
        }
      }

      function applyTimetableSnapshot(snapshot) {
        state.rows = snapshot.rows;
        state.people = snapshot.people;
        state.dataLabel = snapshot.dataLabel;
        const taggedManualCount = state.rows.filter((row) => row.manuallyAdded === true).length;
        const legacyManualCount = Math.max(0, snapshot.manualEntryCount - taggedManualCount);
        if (legacyManualCount) {
          state.rows.filter((row) => row.manuallyAdded !== true).slice(-legacyManualCount)
            .forEach((row) => { row.manuallyAdded = true; });
        }
        state.manualEntryCount = state.rows.filter((row) => row.manuallyAdded === true).length;
      }

      function resetTimetableToBuiltInData() {
        state.rows = window.TIMETABLE_DATA.rows;
        state.people = window.TIMETABLE_DATA.faculty.map((person) => ({ ...person }));
        state.dataLabel = defaultTimetableDataLabel;
        state.manualEntryCount = 0;
      }

      function range() {
        if (state.period === "custom") return { start: state.customStart, end: state.customEnd };
        const value = periods.find((item) => item.id === state.period) || periods[0];
        return { start: value.start, end: value.end };
      }

      function renderDays() {
        el("dayButtons").innerHTML = days.map((day) =>
          `<button class="chip ${state.selectedDays.has(day) ? "active" : ""}" data-day="${day}" aria-pressed="${state.selectedDays.has(day)}" type="button">${day}</button>`
        ).join("");
        const selectedDays = days.filter((day) => state.selectedDays.has(day));
        el("dayCount").textContent = selectedDays.length === days.length
          ? "Whole week"
          : selectedDays.length === 1 ? selectedDays[0] : `${selectedDays.length} selected`;
      }

      function renderPeriods() {
        el("periodButtons").innerHTML = periods.map((item) =>
          `<button class="chip ${state.period === item.id ? "active" : ""}" data-period="${item.id}" aria-pressed="${state.period === item.id}" type="button">${item.label}</button>`
        ).join("");
        el("customRange").hidden = state.period !== "custom";
        const value = range();
        const selectedPeriod = periods.find((item) => item.id === state.period) || periods[0];
        el("periodSummary").textContent = `${selectedPeriod.label} · ${prettyTime(value.start)}–${prettyTime(value.end)}`;
        el("timeNote").textContent = `${prettyTime(value.start)}–${prettyTime(value.end)} · Classes outside this window are hidden.`;
      }

      function currentOptions() {
        if (state.view === "faculty") {
          const queries = state.query.split(",").map((query) => query.trim().toLowerCase()).filter(Boolean);
          return state.people.filter((person) => {
            if (state.departmentFilter !== "all" && person.department.toUpperCase() !== state.departmentFilter) return false;
            return !queries.length || queries.some((query) =>
              person.name.toLowerCase().includes(query) ||
              person.department.toLowerCase().includes(query) ||
              person.id.toLowerCase().includes(query) ||
              state.rows.some((row) =>
                row.id === person.id &&
                [row.courseCode, row.course, row.classId, row.room].some((value) =>
                  String(value || "").toLowerCase().includes(query)
                )
              )
            );
          });
        }
        return roomOptions().filter((room) => room.name.toLowerCase().includes(state.query.toLowerCase()));
      }

      function roomOptions() {
        return [...new Set(state.rows.map((row) => row.room).filter(Boolean))]
          .sort()
          .map((room) => ({ id: room, name: room, department: "Room" }));
      }

      function substituteQuickPickKey(row) {
        return displayScheduleKey(row);
      }

      function primaryClassesDay(details) {
        return details?.dataset.substituteClassesDay || "";
      }

      function renderSubstituteRequestClasses(request) {
        const facultyId = request.facultyId || (request.id === "primary" ? state.substituteAbsenceId : "");
        const person = state.people.find((item) => item.id === facultyId);
        if (!person) {
          return `<div class="substitute-request-classes"><p>Select absent faculty to see class entries.</p></div>`;
        }
        const day = request.day || (request.date ? meetingDay(request.date) : "");
        if (!day) {
          return `<div class="substitute-request-classes"><p>Select a day to see class entries.</p></div>`;
        }
        const dayRows = combineDuplicateScheduleRows(state.rows
          .filter((row) => row.id === person.id && row.day === day)
          .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)));
        return `<div class="substitute-request-classes">
          <div class="substitute-request-classes-header">
            <div class="substitute-request-classes-heading">Classes for ${esc(person.name)} · ${esc(day)}</div>
          </div>
          ${dayRows.length
            ? `<div class="substitute-request-classes-list">${dayRows.map((row) => {
              const courseCode = row.courseCodes.join(" / ");
              const courseLabel = [row.course, courseCode ? `(${courseCode})` : ""].filter(Boolean).join(" ");
              const entryLabel = [courseLabel, row.room, prettyTime(row.start), prettyTime(row.end)].filter(Boolean).join(" - ");
              const isSelected = request.start === row.start && request.end === row.end;
              const timeAttributes = request.id === "primary"
                ? `data-substitute-primary-start="${esc(row.start)}" data-substitute-primary-end="${esc(row.end)}"`
                : `data-substitute-request-start="${esc(row.start)}" data-substitute-request-end="${esc(row.end)}" data-substitute-request-id="${esc(request.id)}"`;
              return `<div class="substitute-request-bulk-class">
                <button class="substitute-request-class-entry${isSelected ? " selected" : ""}" type="button" aria-pressed="${isSelected}" ${timeAttributes}>${esc(entryLabel)}</button>
              </div>`;
            }).join("")}</div>`
            : `<p>No timetable entries for ${esc(day)}.</p>`}
        </div>`;
      }

      function invalidateSubstituteBulkRequest(requestId) {
        state.substituteBulkAssignments.delete(requestId);
      }

      function getSubstituteBulkManualCandidates(requestId, classKey, absentId, day, row, scope) {
        const reservations = [...state.substituteBulkAssignments.entries()]
          .flatMap(([otherRequestId, plan]) => plan.assignments
            .filter((assignment) => assignment.substituteId &&
              (otherRequestId !== requestId || assignment.key !== classKey)));
        const courses = absentCoursesForSlot(absentId, day, row.start, row.end);
        return availableSubstitutes(absentId, day, row.start, row.end, scope)
          .filter((person) => !reservations.some((assignment) =>
            assignment.substituteId === person.id &&
            assignment.day === day &&
            toMinutes(assignment.start) < toMinutes(row.end) &&
            toMinutes(assignment.end) > toMinutes(row.start)
          ))
          .sort((a, b) =>
            Number(teachesAnyCourse(b.id, courses)) - Number(teachesAnyCourse(a.id, courses)) ||
            a.department.localeCompare(b.department) ||
            a.name.localeCompare(b.name)
          );
      }

      function openSubstituteCoverageRequest(requestId, classKey, substituteId) {
        const request = requestId === "primary"
          ? {
            facultyId: state.substituteAbsenceId,
            day: state.substituteDay,
            scope: state.substituteScope
          }
          : state.substituteRequests.find((item) => item.id === requestId);
        const absentId = request?.facultyId;
        const day = request?.day || (request?.date ? meetingDay(request.date) : "");
        const rows = absentId && day
          ? combineDuplicateScheduleRows(state.rows
            .filter((row) => row.id === absentId && row.day === day)
            .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)))
          : [];
        const row = rows.find((item) => substituteQuickPickKey(item) === classKey);
        if (!request || !row) {
          toast("This class is no longer available for a coverage request.");
          return;
        }
        const candidate = getSubstituteBulkManualCandidates(
          requestId,
          classKey,
          absentId,
          day,
          row,
          request.scope || "all"
        ).find((person) => person.id === substituteId);
        if (!candidate) {
          toast("That faculty member is no longer available for this class.");
          return;
        }
        const courseCodes = row.courseCodes.length ? ` (${row.courseCodes.join(" / ")})` : "";
        const formatCoverageTime = (time) =>
          prettyTime(time).replace(/\b(am|pm)\b/, (period) => period.toUpperCase());
        el("substituteCoverageMessage").textContent = [
          `Course: ${row.course || "Class"}${courseCodes}`,
          `Time: ${formatCoverageTime(row.start)} – ${formatCoverageTime(row.end)}`,
          `Venue: ${row.room || "Not specified"}`,
          `Faculty: ${candidate.name}`,
          "",
          "Kindly confirm if you are available to cover this class. Thank you!"
        ].join("\n");
        el("substituteCoverageDialog").classList.add("open");
        el("closeSubstituteCoverageDialog").focus();
      }

      function assignSubstituteManually(requestId, classKey, substituteId) {
        const isPrimary = requestId === "primary";
        const request = isPrimary
          ? {
            facultyId: state.substituteAbsenceId,
            day: state.substituteDay,
            scope: state.substituteScope
          }
          : state.substituteRequests.find((item) => item.id === requestId);
        const absentId = request?.facultyId;
        const day = request?.day || (request?.date ? meetingDay(request.date) : "");
        const rows = absentId && day
          ? combineDuplicateScheduleRows(state.rows
            .filter((row) => row.id === absentId && row.day === day)
            .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)))
          : [];
        const row = rows.find((item) => substituteQuickPickKey(item) === classKey);
        if (!request || !row) {
          toast("This class is no longer available for substitute assignment.");
          return;
        }
        const candidate = getSubstituteBulkManualCandidates(
          requestId,
          classKey,
          absentId,
          day,
          row,
          request.scope || "all"
        ).find((person) => person.id === substituteId);
        if (!candidate) {
          toast("That faculty member is no longer available for this class.");
          return;
        }
        const currentPlan = state.substituteBulkAssignments.get(requestId);
        const assignments = currentPlan && currentPlan.absentId === absentId && currentPlan.day === day
          ? currentPlan.assignments.filter((item) => item.key !== classKey)
          : [];
        const courses = absentCoursesForSlot(absentId, day, row.start, row.end);
        assignments.push({
          key: classKey,
          absentId,
          day,
          start: row.start,
          end: row.end,
          course: row.course,
          courseCodes: row.courseCodes,
          room: row.room,
          courses,
          substituteId: candidate.id
        });
        state.substituteBulkAssignments.set(requestId, { absentId, day, assignments });
        renderResults();
      }

      function renderSubstituteBulkAssignmentResults(requestId) {
        const plan = state.substituteBulkAssignments.get(requestId);
        if (!plan) return "";
        const assigned = plan.assignments.filter((item) => item.substituteId);
        const workload = new Map();
        assigned.forEach((item) => workload.set(
          item.substituteId,
          (workload.get(item.substituteId) || 0) + 1
        ));
        return `<section class="substitute-bulk-results">
          <div class="substitute-bulk-results-heading">
            <strong>Substitute assignment plan</strong>
            <span>${assigned.length} of ${plan.assignments.length} classes assigned · ${workload.size} substitutes</span>
          </div>
          ${workload.size ? `<p class="substitute-bulk-workload">${[...workload.entries()].map(([facultyId, count]) => {
            const faculty = state.people.find((person) => person.id === facultyId);
            return `<span>${esc(faculty?.name || "Faculty")}: ${count} class${count === 1 ? "" : "es"}</span>`;
          }).join("")}</p>` : ""}
          <div class="substitute-bulk-assignment-list">${plan.assignments.map((item) => {
            const faculty = state.people.find((person) => person.id === item.substituteId);
            const courseCode = item.courseCodes.join(" / ");
            const courseLabel = [item.course, courseCode ? `(${courseCode})` : ""].filter(Boolean).join(" ");
            const teachesCourse = faculty && item.courses.length && teachesAnyCourse(faculty.id, item.courses);
            return `<div class="substitute-bulk-assignment">
              <div class="substitute-bulk-class-info">
                <strong>${esc(courseLabel || "Class")}</strong>
                <span>${esc(item.room)} · ${esc(prettyTime(item.start))}–${esc(prettyTime(item.end))}</span>
              </div>
              ${faculty
                ? `<div class="substitute-bulk-assignee"><span class="substitute-bulk-assignee-name">${teachesCourse ? "⭐ " : ""}${esc(faculty.name)}</span><span>${esc(faculty.department)} · ${teachesCourse ? "Same course" : "Available"}</span></div>`
                : `<div class="substitute-bulk-unassigned">No conflict-free substitute available</div>`}
            </div>`;
          }).join("")}</div>
        </section>`;
      }

      function renderSubstituteAvailabilityResult(result) {
        if (!result) return "";
        const key = result.requestId || "primary";
        const absent = state.people.find((person) => person.id === result.absentId);
        const people = result.candidateIds.map((id) => state.people.find((person) => person.id === id)).filter(Boolean);
        const courses = result.courses || [];
        const teachesSameCourseCount = people.filter((person) =>
          courses.length && teachesAnyCourse(person.id, courses)
        ).length;
        const availableClassCount = people.length - teachesSameCourseCount;
        const courseNames = [...new Set(courses
          .map((course) => String(course.courseName || "").trim())
          .filter(Boolean))];
        const courseLabel = courseNames.length ? ` · ${esc(courseNames.join(", "))}` : "";
        const expanded = !state.collapsedSubstituteResults.has(key);
        return `<details class="substitute-result-dropdown" data-substitute-result-key="${esc(key)}"${expanded ? " open" : ""}>
          <summary>
            <span class="substitute-result-title">${esc(absent?.name || "Absent faculty")} · ${esc(substituteDateLabel(result.date))}${courseLabel} · ${esc(prettyTime(result.start))}–${esc(prettyTime(result.end))}</span>
            <span class="substitute-result-count">${people.length} available <span class="substitute-result-chevron" aria-hidden="true"></span></span>
          </summary>
          <div class="substitute-result-content">
            <div class="substitute-results-guide">
              <div class="substitute-results-guide-copy">
                <p class="substitute-active-summary substitute-active-summary-line">
                  <span class="substitute-active-count">Total <strong>${people.length} faculty</strong> available</span>
                  ${courses.length ? `
                    <span class="substitute-course-legend">
                      <span class="substitute-course-guide-star is-course-teacher" aria-hidden="true">⭐</span><strong>(${teachesSameCourseCount}) Same Course Faculty Available</strong><span>(free this slot)</span>
                      <span class="substitute-course-guide-star" aria-hidden="true">☆️</span><strong>(${availableClassCount}) Faculty Available to Engaged Class</strong><span>(free this slot)</span>
                    </span>
                  ` : ""}
                </p>
              </div>
            </div>
            ${people.length
              ? `<div class="substitute-list">${renderSubstituteCandidateCards(people, courses, result.day, result)}</div>`
              : `<div class="substitute-empty">No confirmed substitutes are available for this day and time.</div>`}
          </div>
        </details>`;
      }

      function renderSubstituteQuickPicks() {
        if (state.substituteClassesCleared || state.substituteClassesHidden) return "";
        const formComplete = Boolean(
          state.substituteAbsenceId &&
          (state.substituteSearchMode === "simple" || state.substituteDate)
        );
        let person;
        let day;
        if (formComplete) {
          person = state.people.find((item) => item.id === state.substituteAbsenceId);
          day = state.substituteSearchMode === "simple"
            ? (state.substituteDay || "Mon")
            : meetingDay(state.substituteDate);
        } else {
          const selectedPeople = state.people.filter((item) => state.selected.has(item.id));
          if (state.layout !== "substitute" || state.view !== "faculty" || selectedPeople.length === 0) return "";
          if (selectedPeople.length !== 1) {
            return `<section class="substitute-class-quick-picks"><p>Select one faculty member to see their classes.</p></section>`;
          }
          if (state.selectedDays.size !== 1) {
            return `<section class="substitute-class-quick-picks"><p>Select one day to see this faculty member's classes.</p></section>`;
          }
          person = selectedPeople[0];
          day = [...state.selectedDays][0];
        }
        if (!person) {
          return `<section class="substitute-class-quick-picks"><p>Select one faculty member to see their classes.</p></section>`;
        }
        const requestDayValue = (request) => request.date
          ? meetingDay(request.date)
          : request.day || "";
        const dateTimestamp = (dateValue) => {
          if (!dateValue) return Number.MAX_SAFE_INTEGER;
          const [year, month, date] = dateValue.split("-").map(Number);
          if (!year || !month || !date) return Number.MAX_SAFE_INTEGER;
          return new Date(year, month - 1, date).getTime();
        };
        let scheduleDayEntries = state.substituteSearchMode === "simple"
          ? days.map((weekDay) => ({
            day: weekDay,
            date: dateForWeekday(weekDay)
          }))
          : formComplete
            ? [
              { day, date: state.substituteDate },
              ...state.substituteRequests
                .filter((request) => request.date)
                .map((request) => ({ day: requestDayValue(request), date: request.date, requestId: request.id }))
            ]
            : [{ day, date: "" }];
        if (state.substituteAvailabilityMode === "whole-day") {
          const todayDate = localDateValue(new Date());
          const todayDay = meetingDay(todayDate);
          scheduleDayEntries = [
            { day: todayDay, date: todayDate },
            ...scheduleDayEntries.filter((entry) => entry.day !== todayDay)
          ];
        }
        const uniqueScheduleDays = (scheduleDayEntries
          .filter((item, index, all) =>
            item.day && all.findIndex((other) =>
              (item.date && other.date ? other.date === item.date : other.day === item.day)
            ) === index
          )
          .sort(state.substituteSearchMode === "simple" ? () => 0 : (a, b) => {
            const aTimestamp = dateTimestamp(a.date);
            const bTimestamp = dateTimestamp(b.date);
            if (aTimestamp !== bTimestamp) return aTimestamp - bTimestamp;
            return days.indexOf(a.day) - days.indexOf(b.day);
          }));
        const dayGroups = uniqueScheduleDays.map(({ day: groupDay, date: groupDate, requestId: suppliedRequestId }) => {
          const dayRows = combineDuplicateScheduleRows(state.rows
            .filter((row) => row.id === person.id && row.day === groupDay)
            .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)));
          return {
            day: groupDay,
            date: groupDate,
            rows: dayRows,
            entries: dayRows.filter((row) => !state.dismissedSubstituteQuickPicks.has(substituteQuickPickKey(row))),
            requestId: groupDate !== state.substituteDate
              ? (suppliedRequestId || state.substituteRequests.find((request) =>
                requestDayValue(request) === groupDay && (!request.date || request.date === groupDate)
              )?.id || "")
              : ""
          };
        });
        const allEntries = dayGroups.flatMap((group) => group.entries);
        const allDayEntries = dayGroups.flatMap((group) => group.rows);
        const hasDismissedEntries = allEntries.length !== allDayEntries.length;
        const primaryGroup = dayGroups[0];
        if (!primaryGroup) return "";
        if (!dayGroups.some((group) => group.day === state.substituteActiveClassesDay)) {
          state.substituteActiveClassesDay = primaryGroup.day;
        }
        const activeGroup = dayGroups.find((group) => group.day === state.substituteActiveClassesDay) || primaryGroup;
        const activeDetailsOpen = !state.substituteClassesClosed.has(state.substituteActiveClassesDay);
        const activeRequest = activeGroup.requestId
          ? state.substituteRequests.find((request) => request.id === activeGroup.requestId)
          : null;
        const activeDate = activeRequest?.date || (activeGroup.date || state.substituteDate);
        const activeStart = activeRequest?.start || (activeGroup.date === state.substituteDate ? state.substituteStart : activeGroup.rows[0]?.start || "");
        const activeEnd = activeRequest?.end || (activeGroup.date === state.substituteDate ? state.substituteEnd : activeGroup.rows[activeGroup.rows.length - 1]?.end || "");
        const activeCourses = person.id && activeGroup.day && activeStart && activeEnd
          ? absentCoursesForSlot(person.id, activeGroup.day, activeStart, activeEnd)
          : [];
        const activeCourseSummary = activeCourses.map((course) =>
          course.courseCode ? `${course.courseName} (${course.courseCode})` : course.courseName
        ).join(", ");
        const activeAvailable = person.id && activeGroup.day && activeStart && activeEnd
          ? availableSubstitutes(person.id, activeGroup.day, activeStart, activeEnd, state.substituteScope)
          : [];
        const activeOrderedAvailable = activeCourses.length
          ? [...activeAvailable].sort((a, b) =>
            Number(teachesAnyCourse(b.id, activeCourses)) - Number(teachesAnyCourse(a.id, activeCourses))
          )
          : activeAvailable;
        const activeDayStart = activeGroup.rows[0]?.start || "";
        const activeDayEnd = activeGroup.rows[activeGroup.rows.length - 1]?.end || "";
        const activeDayCourses = activeDayStart && activeDayEnd
          ? absentCoursesForSlot(person.id, activeGroup.day, activeDayStart, activeDayEnd)
          : [];
        const activeDayAvailable = activeGroup.rows.length
          ? availableSubstitutesForClasses(person.id, activeGroup.rows, state.substituteScope)
          : [];
        const weekRows = combineDuplicateScheduleRows(state.rows
          .filter((row) => row.id === person.id)
          .sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day) || a.start.localeCompare(b.start) || a.end.localeCompare(b.end)));
        const weeklyCourses = coursesForSubstituteClasses(weekRows);
        const weeklyAvailable = weekRows.length
          ? availableSubstitutesForClasses(person.id, weekRows, state.substituteScope)
          : [];
        const isWholeDayAvailability = state.substituteAvailabilityMode === "whole-day";
        const isWholeWeekAvailability = state.substituteAvailabilityMode === "whole-week";
        const weekDayGroups = days.map((weekDay) => {
          const rows = weekRows.filter((row) => row.day === weekDay);
          return {
            day: weekDay,
            rows,
            entries: rows.filter((row) => !state.dismissedSubstituteQuickPicks.has(substituteQuickPickKey(row))),
            requestId: ""
          };
        }).filter((group) => group.entries.length);
        const displayedClassGroups = isWholeWeekAvailability
          ? weekDayGroups
          : [{ ...activeGroup }];
        const displayedCourses = isWholeWeekAvailability ? weeklyCourses : isWholeDayAvailability ? activeDayCourses : activeCourses;
        const displayedAvailable = isWholeWeekAvailability ? weeklyAvailable : isWholeDayAvailability ? activeDayAvailable : activeOrderedAvailable;
        const renderQuickPickEntry = (row, index, group) => {
          const rawKey = substituteQuickPickKey(row);
          const key = esc(rawKey);
          const courseCode = row.courseCodes.join(" / ");
          const courseLabel = [row.course, courseCode ? `(${courseCode})` : ""].filter(Boolean).join(" ");
          const entryLabel = [courseLabel, row.room, prettyTime(row.start), prettyTime(row.end)].filter(Boolean).join(" - ");
          const isSelected = isWholeDayAvailability || isWholeWeekAvailability || state.substituteActiveCourseKey === rawKey;
          return `<div class="substitute-quick-pick-row${isSelected ? " selected" : ""}">
            <button class="substitute-quick-pick" type="button" aria-pressed="${isSelected}" data-substitute-quick-pick="${key}" data-substitute-quick-day="${esc(group.day)}" ${group.requestId ? `data-substitute-request-id="${esc(group.requestId)}"` : ""}>
              <span class="substitute-quick-pick-number">${index + 1}</span>
              <span class="substitute-quick-pick-label">${esc(entryLabel)}</span>
            </button>
            <button class="substitute-quick-pick-remove" type="button" data-substitute-quick-remove="${key}" aria-label="Remove ${esc(courseLabel)} at ${esc(prettyTime(row.start))}" title="Remove">×</button>
          </div>`;
        };
        const availabilityLabel = isWholeWeekAvailability
          ? "Available for all classes this week:"
          : isWholeDayAvailability ? "Available for all classes today:" : "Available for selected class:";
        const displayedSameCourseCount = displayedAvailable.filter((candidate) =>
          displayedCourses.length && teachesAnyCourse(candidate.id, displayedCourses)
        ).length;
        const displayedOtherCourseCount = displayedAvailable.length - displayedSameCourseCount;
        return `<div class="substitute-classes-dropdowns" aria-label="Faculty class quick picks">
          <details class="substitute-classes-dropdown" data-substitute-classes-day="${esc(primaryGroup.day)}"${activeDetailsOpen ? " open" : ""}>
            <summary>
              <span>Classes for ${esc(person.name)}${activeDate ? ` · ${esc(substituteDateLabel(activeDate))}` : ""}</span>
              <span class="substitute-day-chips">
                ${dayGroups.map((group, index) => `
                  <span class="substitute-day-dropdown-chip${isWholeWeekAvailability
                    ? " active"
                    : state.substituteSearchMode === "simple" && !group.rows.length
                      ? " no-classes"
                      : group.day === state.substituteActiveClassesDay ? " active" : " inactive"}" role="button" tabindex="0" aria-pressed="${isWholeWeekAvailability || group.day === state.substituteActiveClassesDay}" data-substitute-active-day="${esc(group.day)}">
                    <span>${esc(group.day)}</span>
                    <span class="substitute-classes-chevron${(isWholeWeekAvailability || group.day === state.substituteActiveClassesDay) && activeDetailsOpen ? " open" : ""}" aria-hidden="true"></span>
                  </span>
                `).join("")}
              </span>
              <span class="substitute-classes-section-actions">
                <button class="button small" type="button" data-substitute-show-again-all>Show Again</button>
                ${state.substituteSearchMode === "custom" ? `<button class="button small" type="button" data-substitute-clear-classes>Close</button>` : ""}
              </span>
            </summary>
            <div class="substitute-combined-day-content">
              ${activeDetailsOpen && (isWholeWeekAvailability ? weekDayGroups.length : activeGroup.entries.length) ? `<p class="substitute-course-hint substitute-course-hint-${state.substituteSearchMode}">${isWholeWeekAvailability ? "All classes across the week are selected." : "Tap a course to see available faculty members."}</p>` : ""}
              ${displayedClassGroups.some((group) => group.entries.length)
                ? isWholeWeekAvailability
                  ? displayedClassGroups.map((group) => `<div class="substitute-combined-day-group"><strong class="substitute-combined-day-heading">${esc(group.day)}</strong><div class="substitute-quick-picks-list">${group.entries.map((row, index) => renderQuickPickEntry(row, index, group)).join("")}</div></div>`).join("")
                  : `<div class="substitute-quick-picks-list">${activeGroup.entries.map((row, index) => renderQuickPickEntry(row, index, activeGroup)).join("")}</div>`
                : `<p>${isWholeWeekAvailability
                  ? weekRows.length ? "All class entries have been removed for this week." : "No timetable entries this week."
                  : activeGroup.rows.length ? "All class entries have been removed from this day." : `No timetable entries for ${esc(activeGroup.day)}.`}</p>`}
              ${activeDetailsOpen ? `
                ${weekRows.length ? `<div class="substitute-availability-mode" role="group" aria-label="Availability scope">
                  ${activeGroup.rows.length ? `<button class="button small${!isWholeDayAvailability && !isWholeWeekAvailability ? " primary" : ""}" type="button" data-substitute-availability-mode="class" aria-pressed="${!isWholeDayAvailability && !isWholeWeekAvailability}">Selected class</button>` : ""}
                  ${activeGroup.rows.length ? `<button class="button small${isWholeDayAvailability ? " primary" : ""}" type="button" data-substitute-availability-mode="whole-day" aria-pressed="${isWholeDayAvailability}">Free for all classes today</button>` : ""}
                  <button class="button small${isWholeWeekAvailability ? " primary" : ""}" type="button" data-substitute-availability-mode="whole-week" aria-pressed="${isWholeWeekAvailability}">Free for all classes this week</button>
                </div>` : ""}
                ${isWholeWeekAvailability ? `<p class="substitute-course-hint">Checking all ${weekRows.length} classes across ${[...new Set(weekRows.map((row) => row.day))].join(", ")}.</p>` : ""}
                <div class="substitute-results-dropdown substitute-results-in-course-card">
                  <div class="substitute-results-panel">
                    <div class="substitute-results-guide">
                      <div class="substitute-results-guide-copy">
                        <p class="substitute-active-summary substitute-active-summary-line">
                          <span class="substitute-active-count">${availabilityLabel} <strong>${displayedAvailable.length} faculty</strong></span>
                          ${displayedCourses.length ? `
                            <span class="substitute-course-legend">
                              <span class="substitute-course-guide-star is-course-teacher" aria-hidden="true">⭐</span><strong>(${displayedSameCourseCount}) Same Course Faculty Available</strong><span>${isWholeWeekAvailability ? "(free for all classes this week)" : isWholeDayAvailability ? "(free for all classes today)" : "(free this slot)"}</span>
                              <span class="substitute-course-guide-star" aria-hidden="true">☆️</span><strong>(${displayedOtherCourseCount}) Faculty Available to Engaged Class</strong><span>${isWholeWeekAvailability ? "(free for all classes this week)" : isWholeDayAvailability ? "(free for all classes today)" : "(free this slot)"}</span>
                            </span>
                          ` : ""}
                        </p>
                      </div>
                    </div>
                    <div class="substitute-results-dropdown-body">
                      ${displayedAvailable.length
                        ? `<div class="substitute-list">${renderSubstituteCandidateCards(displayedAvailable, displayedCourses, activeGroup.day, isWholeDayAvailability || isWholeWeekAvailability ? {
                          wholeDay: isWholeDayAvailability,
                          wholeWeek: isWholeWeekAvailability
                        } : {
                          absentId: person.id,
                          day: activeGroup.day,
                          start: activeStart,
                          end: activeEnd,
                          requestId: activeGroup.requestId || "primary"
                        })}</div>`
                        : `<div class="substitute-empty">${isWholeWeekAvailability ? "No faculty are free for every class this week." : isWholeDayAvailability ? "No faculty are free for every class on this day." : "No confirmed substitutes are available for this day and time."}</div>`}
                    </div>
                  </div>
                  <button class="button substitute-save-pdf" type="button" data-substitute-save-pdf>${isWholeWeekAvailability ? "Save week as PDF" : isWholeDayAvailability ? "Save day as PDF" : "Save as PDF"}</button>
                </div>
              ` : ""}
            </div>
          </details>
        </div>`;
      }

      function renderPeople() {
        const options = currentOptions();
        const isFaculty = state.view === "faculty";
        el("entityHeading").textContent = isFaculty ? "Faculty" : "Rooms";
        el("selectionCount").textContent = `${state.selected.size} selected`;
        el("everyoneButton").hidden = !isFaculty;
        el("csButton").hidden = !isFaculty;
        el("seButton").hidden = !isFaculty;
        [["everyoneButton", "all"], ["csButton", "CS"], ["seButton", "SE"]].forEach(([buttonId, department]) => {
          const button = el(buttonId);
          const isActive = state.departmentFilter === department;
          button.classList.toggle("active", isActive);
          button.setAttribute("aria-pressed", String(isActive));
        });
        el("savedGroupsDisclosure").hidden = !isFaculty;
        el("groupSelect").hidden = true;
        el("savedGroupControls").hidden = !isFaculty;
        el("savedGroupPicker").hidden = !isFaculty;
        el("saveGroupButton").hidden = !isFaculty;
        el("manageGroupsButton").hidden = !isFaculty;
        el("groupTableButton").hidden = !isFaculty;
        el("roomTableButton").hidden = isFaculty;
        el("searchInput").placeholder = isFaculty ? "Search faculty (comma-separated), course or room" : "Find a room";
        el("peopleList").setAttribute("aria-label", isFaculty ? "Select faculty" : "Select rooms");
        el("peopleList").classList.toggle("faculty-people-list", isFaculty);
        el("peopleList").innerHTML = options.length ? options.map((person) =>
          `<label class="person-option"><input type="checkbox" data-person="${esc(person.id)}" ${state.selected.has(person.id) ? "checked" : ""}><span class="person-name">${esc(person.name)}</span><span class="tag">${esc(person.department)}</span></label>`
        ).join("") : `<div class="empty-small">No ${isFaculty ? "faculty" : "rooms"} match this search.</div>`;
        renderGroups();
        renderSelectedFaculty();
      }

      function renderSelectedFaculty() {
        const selectedPeople = state.view === "faculty"
          ? state.people.filter((person) => state.selected.has(person.id))
          : [];
        const count = selectedPeople.length;
        const saveButton = el("saveGroupButton");
        saveButton.textContent = `Save Group (${count})`;
        saveButton.classList.toggle("primary", count > 0);
        saveButton.classList.toggle("soft", count === 0);
        if (!count) saveButton.classList.remove("save-group-pulse");
        el("selectedFacultySummary").textContent = "Faculty names";
        el("selectedFacultyDetails").hidden = count === 0;
        if (!count) el("selectedFacultyDetails").open = false;
        el("selectedFacultyList").innerHTML = selectedPeople.map((person, index) =>
          `<div class="selected-faculty-item"><span class="selected-faculty-number">${index + 1}</span><span class="selected-faculty-name">${esc(person.name)}</span><span class="tag">${esc(person.department)}</span></div>`
        ).join("");
      }

      function pulseSaveGroupButton() {
        if (!state.selected.size || state.view !== "faculty") return;
        if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const button = el("saveGroupButton");
        button.classList.remove("save-group-pulse");
        void button.offsetWidth;
        button.classList.add("save-group-pulse");
      }

      function renderGroups() {
        const select = el("groupSelect");
        const pickerButton = el("savedGroupPickerButton");
        const pickerValue = el("savedGroupPickerValue");
        const menu = el("savedGroupPickerMenu");
        const selectedValue = select.value;
        let groups;
        try {
          groups = readSavedGroups();
        } catch (error) {
          console.error("Could not read saved groups", error);
          select.innerHTML = `<option value="">Saved groups unavailable</option>`;
          pickerValue.textContent = "Saved groups unavailable";
          pickerButton.disabled = true;
          menu.innerHTML = "";
          return;
        }
        select.innerHTML = groups.length
          ? `<option value="">Choose a saved group</option>${groups.map((group, index) => `<option value="${index}">${esc(group.name)}</option>`).join("")}`
          : `<option value="">No saved groups yet</option>`;
        const selectedGroup = selectedValue && groups[Number(selectedValue)];
        pickerValue.textContent = selectedGroup ? selectedGroup.name : groups.length ? "Choose a saved group" : "No saved groups yet";
        pickerButton.disabled = !groups.length;
        menu.innerHTML = groups.map((group, index) => `
          <div class="saved-group-picker-item" role="listitem">
            <button class="saved-group-picker-choice" type="button" data-load-saved-group="${index}" aria-pressed="${selectedValue === String(index)}"><span class="saved-group-number">${index + 1}.</span> ${esc(group.name)}</button>
            <span class="saved-group-picker-actions">
              <button class="button small" type="button" data-saved-group-index="${index}" data-saved-group-direction="up" aria-label="Move ${esc(group.name)} up" ${index === 0 ? "disabled" : ""}>↑</button>
              <button class="button small" type="button" data-saved-group-index="${index}" data-saved-group-direction="down" aria-label="Move ${esc(group.name)} down" ${index === groups.length - 1 ? "disabled" : ""}>↓</button>
            </span>
          </div>
        `).join("");
        if (selectedValue && groups[Number(selectedValue)]) select.value = selectedValue;
      }

      function closeSavedGroupPicker() {
        el("savedGroupPicker").classList.remove("open");
        el("savedGroupPickerButton").setAttribute("aria-expanded", "false");
      }

      function moveSavedGroup(from, direction) {
        const groups = readSavedGroups();
        const offset = direction === "up" ? -1 : direction === "down" ? 1 : 0;
        const to = from + offset;
        if (!offset || !Number.isInteger(from) || !groups[from] || !groups[to]) {
          throw new Error("That saved group can no longer be moved.");
        }
        const select = el("groupSelect");
        const selectedIndex = select.value === "" ? -1 : Number(select.value);
        const [group] = groups.splice(from, 1);
        groups.splice(to, 0, group);
        localStorage.setItem("timetable-groups", JSON.stringify(groups));
        if (selectedIndex >= 0) {
          const nextSelectedIndex = selectedIndex === from
            ? to
            : from < selectedIndex && to >= selectedIndex
            ? selectedIndex - 1
            : from > selectedIndex && to <= selectedIndex
            ? selectedIndex + 1
            : selectedIndex;
          select.value = String(nextSelectedIndex);
        }
        renderPeople();
        renderResults();
      }

      function deleteSavedGroup(index) {
        const groups = readSavedGroups();
        const group = groups[index];
        if (!group) throw new Error("That saved group could not be found.");
        if (!window.confirm(`Delete the group "${group.name}"?`)) return false;
        const select = el("groupSelect");
        const selectedIndex = select.value === "" ? -1 : Number(select.value);
        groups.splice(index, 1);
        localStorage.setItem("timetable-groups", JSON.stringify(groups));
        if (selectedIndex === index) select.value = "";
        else if (selectedIndex > index) select.value = String(selectedIndex - 1);
        renderPeople();
        if (!groups.length) closeSavedGroupPicker();
        toast("Group deleted.");
        return true;
      }

      function readSavedGroups() {
        const groups = JSON.parse(localStorage.getItem("timetable-groups") || "[]");
        if (!Array.isArray(groups) || groups.some((group) =>
          !group || typeof group.name !== "string" || !Array.isArray(group.ids)
        )) {
          throw new Error("Saved groups have an invalid format.");
        }
        return groups;
      }

      function readGroupsBackupFile(file) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result !== "string") {
              reject(new Error("The selected backup could not be read as text."));
              return;
            }
            resolve(reader.result);
          };
          reader.onerror = () => reject(reader.error || new Error("Could not read the selected backup."));
          reader.readAsText(file);
        });
      }

      function validateSavedGroupsData(groups) {
        if (!Array.isArray(groups)) throw new Error("Saved groups have an invalid format.");
        if (groups.length > 500) throw new Error("The backup contains too many groups.");
        return groups.map((group, index) => {
          if (!group || typeof group.name !== "string" || !Array.isArray(group.ids)) {
            throw new Error(`Group ${index + 1} has an invalid format.`);
          }
          const name = group.name.trim();
          if (!name || name.length > 40) throw new Error(`Group ${index + 1} must have a name of 1 to 40 characters.`);
          if (group.ids.length > 500 || group.ids.some((id) =>
            typeof id !== "string" || !id.trim() || id.length > 100
          )) {
            throw new Error(`Group "${name}" contains invalid faculty IDs.`);
          }
          return { name, ids: [...new Set(group.ids)] };
        });
      }

      function validateReminderHistory(reminders) {
        if (!reminders || typeof reminders !== "object" || Array.isArray(reminders) ||
          Object.values(reminders).some((value) => typeof value !== "boolean")) {
          throw new Error("Meeting reminder history has an invalid format.");
        }
        return reminders;
      }

      function readUserScheduleBackup() {
        const stored = localStorage.getItem("timetable-user-schedule");
        if (!stored) return null;
        try {
          return validateTimetableSnapshot(JSON.parse(stored));
        } catch (error) {
          throw new Error(`Saved timetable data could not be exported: ${error.message}`);
        }
      }

      function parseAppBackup(text) {
        let backup;
        try {
          backup = JSON.parse(text);
        } catch {
          throw new Error("The selected file is not valid JSON.");
        }
        if (!backup || backup.format !== appBackupFormat || backup.version !== appBackupVersion ||
          !backup.data || typeof backup.data !== "object" || Array.isArray(backup.data) ||
          !Array.isArray(backup.data.groups) || !Array.isArray(backup.data.meetings) ||
          !Object.prototype.hasOwnProperty.call(backup.data, "userSchedule") ||
          !Object.prototype.hasOwnProperty.call(backup.data, "reminderHistory")) {
          throw new Error("This is not a supported full timetable backup.");
        }
        const userSchedule = backup.data.userSchedule === null
          ? null
          : validateTimetableSnapshot(backup.data.userSchedule);
        return {
          groups: validateSavedGroupsData(backup.data.groups),
          meetings: validateMeetings(backup.data.meetings),
          userSchedule,
          reminderHistory: validateReminderHistory(backup.data.reminderHistory)
        };
      }

      let dataBackupBusy = false;

      function showDataBackupOptions() {
        dataBackupBusy = false;
        el("dataBackupOptions").hidden = false;
        el("dataBackupProgress").hidden = true;
        el("dataBackupProgress").setAttribute("aria-busy", "false");
        el("dataBackupResult").hidden = true;
      }

      function showDataBackupProgress(message) {
        dataBackupBusy = true;
        el("dataBackupOptions").hidden = true;
        el("dataBackupProgressMessage").textContent = message;
        el("dataBackupProgress").setAttribute("aria-busy", "true");
        el("dataBackupProgress").hidden = false;
        el("dataBackupResult").hidden = true;
      }

      function showDataBackupResult(success, title, message) {
        dataBackupBusy = false;
        el("dataBackupOptions").hidden = true;
        el("dataBackupProgress").hidden = true;
        el("dataBackupProgress").setAttribute("aria-busy", "false");
        el("dataBackupResultIcon").textContent = success ? "✓" : "!";
        el("dataBackupResultIcon").classList.toggle("is-error", !success);
        el("dataBackupResultTitle").textContent = title;
        el("dataBackupResultMessage").textContent = message;
        el("dataBackupResult").hidden = false;
        el("closeDataBackupResult").focus();
      }

      function waitForDataBackupRender() {
        return new Promise((resolve) => window.requestAnimationFrame(() => window.setTimeout(resolve, 0)));
      }

      async function exportAppBackup() {
        showDataBackupProgress("Exporting your data...");
        await waitForDataBackupRender();
        let downloadUrl = "";
        let link;
        try {
          const groups = validateSavedGroupsData(readSavedGroups());
          const meetings = readMeetings();
          const reminderHistory = validateReminderHistory(
            JSON.parse(localStorage.getItem("timetable-meeting-reminders") || "{}")
          );
          const backup = {
            format: appBackupFormat,
            version: appBackupVersion,
            exportedAt: new Date().toISOString(),
            data: {
              groups,
              meetings,
              userSchedule: readUserScheduleBackup(),
              reminderHistory
            }
          };
          const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
          downloadUrl = URL.createObjectURL(blob);
          link = document.createElement("a");
          link.href = downloadUrl;
          link.download = `foc-timetable-backup-${new Date().toISOString().slice(0, 10)}.json`;
          link.hidden = true;
          document.body.appendChild(link);
          link.click();
          link.remove();
          const urlToRevoke = downloadUrl;
          window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 1000);
          downloadUrl = "";
          showDataBackupResult(
            true,
            "Backup exported",
            `Exported ${groups.length} group${groups.length === 1 ? "" : "s"} and ${meetings.length} meeting${meetings.length === 1 ? "" : "s"}. Your backup download has started.`
          );
        } catch (error) {
          if (link) link.remove();
          if (downloadUrl) URL.revokeObjectURL(downloadUrl);
          console.error("Could not export full timetable backup", error);
          showDataBackupResult(false, "Export failed", error.message || "Could not export full timetable backup.");
        }
      }

      function applyAppBackup(backup) {
        const replacements = [
          ["timetable-groups", JSON.stringify(backup.groups)],
          ["timetable-meetings", JSON.stringify(backup.meetings)],
          ["timetable-user-schedule", backup.userSchedule ? JSON.stringify(backup.userSchedule) : null],
          ["timetable-meeting-reminders", JSON.stringify(backup.reminderHistory)]
        ];
        const previousValues = replacements.map(([key]) => [key, localStorage.getItem(key)]);
        try {
          replacements.forEach(([key, value]) => {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          });
        } catch (error) {
          try {
            appBackupStorageKeys.forEach((key) => localStorage.removeItem(key));
            previousValues.forEach(([key, value]) => {
              if (value !== null) localStorage.setItem(key, value);
            });
          } catch (rollbackError) {
            console.error("Could not restore existing data after failed backup import", rollbackError);
            throw new Error("Import failed and the previous browser data could not be fully restored.");
          }
          throw new Error(`Could not import the backup; existing data was restored. ${error.message}`);
        }

        if (backup.userSchedule) applyTimetableSnapshot(backup.userSchedule);
        else resetTimetableToBuiltInData();
        state.selected.clear();
        state.selectedByView.faculty.clear();
        state.selectedByView.rooms.clear();
        state.groupTableFacultyIds.clear();
        state.query = "";
        el("searchInput").value = "";
        render();
        renderMeetings();
      }

      async function importAppBackup(file) {
        if (file.size > appBackupMaxBytes) throw new Error("The backup file must be 5 MB or smaller.");
        const backup = parseAppBackup(await readGroupsBackupFile(file));
        applyAppBackup(backup);
        return true;
      }

      function closeDataBackupDialog() {
        if (dataBackupBusy) return;
        el("dataBackupDialog").classList.remove("open");
        showDataBackupOptions();
        el("dataBackupButton").focus();
      }

      function renderGroupMembers() {
        const query = el("groupSearch").value.trim().toLowerCase();
        const people = state.people.filter((person) =>
          person.name.toLowerCase().includes(query) ||
          person.department.toLowerCase().includes(query) ||
          person.id.toLowerCase().includes(query)
        );
        el("groupMembers").innerHTML = people.length ? people.map((person) =>
          `<label class="person-option"><input type="checkbox" data-group-member="${esc(person.id)}" ${draftGroupIds.has(person.id) ? "checked" : ""}><span class="person-name">${esc(person.name)}</span><span class="tag">${esc(person.department)}</span></label>`
        ).join("") : `<div class="empty-small">No faculty match this search.</div>`;
        el("groupMemberCount").textContent = `${draftGroupIds.size} selected`;
      }

      function loadGroupIntoEditor(index) {
        const groups = readSavedGroups();
        const group = groups[index];
        if (!group) throw new Error("That saved group could not be found.");
        editingGroupIndex = index;
        el("groupName").value = group.name;
        draftGroupIds = new Set(group.ids.filter((id) => state.people.some((person) => person.id === id)));
        renderGroupMembers();
      }

      function openGroupEditor(mode, index) {
        try {
          const groups = readSavedGroups();
          if (mode === "edit" && !groups.length) {
            toast("Create a group first, then you can edit its members.");
            return;
          }
          groupDialogMode = mode;
          editingGroupIndex = -1;
          draftGroupIds = mode === "create"
            ? new Set([...state.selected].filter((id) => state.people.some((person) => person.id === id)))
            : new Set();
          el("dialogTitle").textContent = mode === "create" ? "Create faculty group" : "Edit faculty group";
          el("groupHint").textContent = mode === "create"
            ? "Choose a name and faculty. You can edit this group later."
            : "Rename the group or check and uncheck faculty to update its members.";
          el("groupPickerWrap").hidden = mode !== "edit";
          el("deleteGroupButton").hidden = mode !== "edit";
          el("saveGroupSubmit").textContent = mode === "create" ? "Create group" : "Save changes";
          el("manageGroupSelect").innerHTML = groups.map((group, groupIndex) =>
            `<option value="${groupIndex}">${esc(group.name)}</option>`
          ).join("");
          el("groupSearch").value = "";
          if (mode === "create") {
            el("groupName").value = "";
          } else {
            loadGroupIntoEditor(index || 0);
            el("manageGroupSelect").value = String(editingGroupIndex);
          }
          renderGroupMembers();
          el("groupDialog").classList.add("open");
          el("groupName").focus();
        } catch (error) {
          console.error("Could not open group editor", error);
          toast(error.message || "Could not open saved groups.");
        }
      }

      function classRowsFor(entityId, day) {
        return state.rows.filter((row) => (state.view === "faculty" ? row.id === entityId : row.room === entityId) && row.day === day)
          .sort((a, b) => a.start.localeCompare(b.start));
      }

      function displayScheduleKey(row) {
        return JSON.stringify([
          row.id,
          row.day,
          row.start,
          row.end,
          normalizedName(row.course),
          row.room || ""
        ]);
      }

      function combineDuplicateScheduleRows(rows) {
        const grouped = new Map();
        rows.forEach((row) => {
          const key = displayScheduleKey(row);
          let entry = grouped.get(key);
          if (!entry) {
            entry = { ...row, courseCodes: [], classIds: [] };
            grouped.set(key, entry);
          }
          const courseCode = String(row.courseCode || "").trim();
          const classId = String(row.classId || "").trim();
          if (courseCode && !entry.courseCodes.includes(courseCode)) entry.courseCodes.push(courseCode);
          if (classId && !entry.classIds.includes(classId)) entry.classIds.push(classId);
        });
        return [...grouped.values()];
      }

      function sharedFreeIntervals(people, day, start, end) {
        const startMin = toMinutes(start);
        const endMin = toMinutes(end);
        const busy = people.flatMap((person) => classRowsFor(person.id, day)
          .map((row) => ({
            start: Math.max(startMin, toMinutes(row.start)),
            end: Math.min(endMin, toMinutes(row.end))
          }))
          .filter((interval) => interval.end > interval.start)
        ).sort((a, b) => a.start - b.start);
        const free = [];
        let cursor = startMin;
        busy.forEach((interval) => {
          if (interval.start > cursor && interval.start - cursor > 10) {
            free.push({ start: cursor, end: interval.start });
          }
          cursor = Math.max(cursor, interval.end);
        });
        if (endMin > cursor && endMin - cursor > 10) free.push({ start: cursor, end: endMin });
        return free;
      }

      function hasClassesInRange(person) {
        if (state.view === "faculty" && person.scheduledSlots === 0) return true;
        const { start, end } = range();
        const startMin = toMinutes(start);
        const endMin = toMinutes(end);
        return [...state.selectedDays].some((day) => classRowsFor(person.id, day).some((row) =>
          toMinutes(row.end) > startMin && toMinutes(row.start) < endMin
        ));
      }

      function timelineMarkup(rows, start, end, compact, day, noSchedule) {
        const startMin = toMinutes(start);
        const endMin = toMinutes(end);
        const duration = Math.max(1, endMin - startMin);
        let segments = [];
        if (noSchedule) {
          segments.push({ start: startMin, end: endMin, kind: "unknown" });
        } else {
          let cursor = startMin;
          rows.forEach((row) => {
            const classStart = Math.max(startMin, toMinutes(row.start));
            const classEnd = Math.min(endMin, toMinutes(row.end));
            if (classStart > cursor) segments.push({ start: cursor, end: classStart, kind: "free" });
            if (classEnd > Math.max(cursor, classStart)) {
              segments.push({ start: Math.max(cursor, classStart), end: classEnd, kind: "class", label: row.course });
            }
            cursor = Math.max(cursor, classEnd);
          });
          if (cursor < endMin) segments.push({ start: cursor, end: endMin, kind: "free" });
          if (!segments.length) segments.push({ start: startMin, end: endMin, kind: "free" });
        }
        const contents = segments.map((segment) => {
          const width = (segment.end - segment.start) / duration * 100;
          const shortGap = segment.kind === "free" && segment.end - segment.start <= 10;
          const displayKind = shortGap && compact ? "short-gap" : segment.kind;
          const letter = shortGap ? "" : segment.kind === "free" ? "F" : segment.kind === "class" ? "C" : "";
          const label = letter && width >= 4
            ? `<span class="segment-label availability-letter ${segment.kind}">${letter}</span>`
            : "";
          const title = segment.kind === "class"
            ? `${esc(segment.label)} · ${prettyTime(toTime(segment.start))}–${prettyTime(toTime(segment.end))}`
            : shortGap
              ? `Short break (not counted as free) · ${prettyTime(toTime(segment.start))}–${prettyTime(toTime(segment.end))}`
            : segment.kind === "unknown"
              ? "No schedule data"
              : `Available · ${prettyTime(toTime(segment.start))}–${prettyTime(toTime(segment.end))}`;
          return `<div class="time-segment ${displayKind}" style="width:${width}%" title="${title}">${label}</div>`;
        }).join("");
        return `<div class="timeline${compact ? " compact" : ""}" aria-label="${esc(day)} schedule ${esc(start)} to ${esc(end)}">${contents}</div>`;
      }

      function renderScheduleLegend() {
        return `<div class="group-legend" aria-label="Schedule legend">
          <span><i class="legend-swatch available">F</i> Free</span>
          <span><i class="legend-swatch reserved">C</i> Class</span>
          <span><i class="legend-swatch short-gap"></i> Short break (not free)</span>
          <span><i class="legend-swatch unknown"></i> No schedule data</span>
        </div>`;
      }

      function renderGroupTable(people, start, end, selectedPeople) {
        const startMin = toMinutes(start);
        const duration = toMinutes(end) - startMin;
        const midpoint = toTime(startMin + duration / 2);
        const selectedDays = [...state.selectedDays].sort((a, b) => days.indexOf(a) - days.indexOf(b));
        const entityName = state.view === "faculty" ? "Faculty" : "Rooms";
        const entityLabel = state.view === "faculty" ? "faculty" : "room";
        const entityPlural = state.view === "faculty" ? "faculty" : "rooms";
        const visibleEntities = selectedPeople.filter((person) => state.groupTableFacultyIds.has(person.id));
        const checkedEntityLabel = state.view === "faculty"
          ? "Faculty"
          : visibleEntities.length === 1 ? "Room" : "Rooms";
        const visibleIds = new Set(visibleEntities.map((person) => person.id));
        const tablePeople = people.filter((person) => visibleIds.has(person.id));
        const unknownEntities = visibleEntities.filter((person) => person.scheduledSlots === 0);
        const commonFreeDays = unknownEntities.length ? "" : selectedDays.map((day) => {
          const intervals = sharedFreeIntervals(visibleEntities, day, start, end);
          const ranges = intervals.length
            ? intervals.map((interval) => `<span class="common-free-range">${prettyTime(toTime(interval.start))}–${prettyTime(toTime(interval.end))}</span>`).join("")
            : `<span class="common-free-none">No shared free time longer than 10 minutes</span>`;
          return `<div class="common-free-day"><strong>${esc(day)}</strong><div class="common-free-ranges">${ranges}</div></div>`;
        }).join("");
        const entityOptions = selectedPeople.map((person) =>
          `<label class="group-table-faculty-option"><input type="checkbox" data-group-table-faculty="${esc(person.id)}" ${visibleIds.has(person.id) ? "checked" : ""}><span>${esc(person.name)}</span></label>`
        ).join("");
        const entityFilter = `<section class="group-table-faculty" aria-label="${entityName} shown in table">
          <div class="group-table-faculty-head">
            <strong>${entityName} in table (${visibleEntities.length}/${selectedPeople.length})</strong>
            <button class="button" type="button" data-group-table-select="all">Select all</button>
            <button class="button" type="button" data-group-table-select="none">Clear</button>
          </div>
          <div class="group-table-faculty-list">${entityOptions || `<span class="common-free-none">No ${entityPlural} selected.</span>`}</div>
        </section>`;
        const commonFreeSummary = state.view === "faculty" ? `<section class="common-free-summary">
          <div class="common-free-heading">
            <h3>Common Free Time for all ${visibleEntities.length} Checked ${checkedEntityLabel}</h3>
            <button class="button" type="button" data-group-table-action="save-pdf">Save as PDF</button>
          </div>
          <p>These are the times when everyone checked above is free. Free gaps of 10 minutes or less are excluded. In the print dialog, choose “Save as PDF”.</p>
          ${!visibleEntities.length
            ? `<p class="common-free-warning">Select at least one ${entityLabel} above to calculate common free time.</p>`
            : unknownEntities.length
            ? `<p class="common-free-warning">Cannot confirm shared free times because schedule data is missing for: ${unknownEntities.map((person) => esc(person.name)).join(", ")}.</p>`
            : `<div class="common-free-days">${commonFreeDays}</div>`}
        </section>` : "";
        const individualRoomAvailability = state.view === "rooms"
          ? `<section class="common-free-summary room-individual-summary">
              <div class="common-free-heading">
                <h3>Room Availability for Meetings &amp; Activities</h3>
                <button class="button" type="button" data-group-table-action="save-pdf">Save as PDF</button>
              </div>
              <p>Each checked room’s available times are listed separately. Gaps of 10 minutes or less are excluded.</p>
              ${visibleEntities.length
                ? `<div class="room-individual-list">${visibleEntities.map((room) => `
                    <section class="room-individual-card">
                      <h4>${esc(room.name)}</h4>
                      <div class="common-free-days">${selectedDays.map((day) => {
                        const intervals = sharedFreeIntervals([room], day, start, end);
                        const ranges = intervals.length
                          ? intervals.map((interval) => `<span class="common-free-range">${prettyTime(toTime(interval.start))}–${prettyTime(toTime(interval.end))}</span>`).join("")
                          : `<span class="common-free-none">No free slot longer than 10 minutes</span>`;
                        return `<div class="common-free-day"><strong>${esc(day)}</strong><div class="common-free-ranges">${ranges}</div></div>`;
                      }).join("")}</div>
                    </section>
                  `).join("")}</div>`
                : `<p class="common-free-warning">Select at least one room above to show its available times.</p>`}
            </section>`
          : "";
        const rows = tablePeople.flatMap((person) => selectedDays.map((day) => {
          const noSchedule = person.scheduledSlots === 0;
          const dayRows = classRowsFor(person.id, day).filter((row) =>
            toMinutes(row.end) > toMinutes(start) && toMinutes(row.start) < toMinutes(end)
          );
          const personDetails = state.view === "faculty"
            ? `${esc(person.department)} · ${person.portalMatched === false ? "No portal ID" : `Portal ID ${esc(person.id)}`}`
            : "Room schedule";
          return `<tr>
            <th scope="row">${esc(person.name)}<small>${personDetails}</small></th>
            <td>${esc(day)}</td>
            <td>${timelineMarkup(dayRows, start, end, true, day, noSchedule)}</td>
          </tr>`;
        })).join("") || `<tr><td colspan="3" class="common-free-none">No ${entityPlural} selected for the table.</td></tr>`;
        return `${renderScheduleLegend()}
        ${entityFilter}
        <div class="combined-table-wrap">
          <table class="combined-table">
            <thead><tr>
              <th scope="col">${entityName}</th>
              <th scope="col">Day</th>
              <th scope="col"><div class="combined-axis"><span>${esc(prettyTime(start))}</span><span>${esc(prettyTime(midpoint))}</span><span>${esc(prettyTime(end))}</span></div>Availability</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        ${commonFreeSummary}
        ${individualRoomAvailability}`;
      }

      function saveCommonFreePdf(people, start, end) {
        const entityName = state.view === "faculty" ? "Faculty" : "Rooms";
        const entityLabel = state.view === "faculty" ? "faculty" : "room";
        const entityPlural = state.view === "faculty" ? "faculty" : "rooms";
        if (!people.length) {
          toast(`Select at least one ${entityLabel} above first.`);
          return;
        }
        const selectedDays = [...state.selectedDays].sort((a, b) => days.indexOf(a) - days.indexOf(b));
        const unknownEntities = people.filter((person) => person.scheduledSlots === 0);
        const daySections = unknownEntities.length ? "" : selectedDays.map((day) => {
          const intervals = sharedFreeIntervals(people, day, start, end);
          const ranges = intervals.length
            ? intervals.map((interval) =>
              `<span class="range">${prettyTime(toTime(interval.start))}–${prettyTime(toTime(interval.end))}</span>`
            ).join("")
            : `<span class="none">No shared free time longer than 10 minutes</span>`;
          return `<section class="day"><h2>${esc(day)}</h2><div class="ranges">${ranges}</div></section>`;
        }).join("");
        const missingMessage = unknownEntities.length
          ? `<div class="warning">Cannot confirm shared free times because schedule data is missing for: ${unknownEntities.map((person) => esc(person.name)).join(", ")}.</div>`
          : daySections;
        const entityList = people.map((person) => `<li>${esc(person.name)}${state.view === "faculty" ? ` <span>${esc(person.department)}</span>` : ""}</li>`).join("");
        const availabilityRows = people.flatMap((person) => selectedDays.map((day) => {
          const dayRows = classRowsFor(person.id, day).filter((row) =>
            toMinutes(row.end) > toMinutes(start) && toMinutes(row.start) < toMinutes(end)
          );
          const details = state.view === "faculty"
            ? `${esc(person.department)} · ${person.portalMatched === false ? "No portal ID" : `Portal ID ${esc(person.id)}`}`
            : "Room schedule";
          return `<tr>
            <th scope="row">${esc(person.name)}<small>${details}</small></th>
            <td>${esc(day)}</td>
            <td>${timelineMarkup(dayRows, start, end, true, day, person.scheduledSlots === 0)}</td>
          </tr>`;
        })).join("");
        const availabilityTable = `<section class="group-table"><h2>${entityName} Availability Table</h2>
          <div class="table-legend"><span><i class="swatch free">F</i> Free</span><span><i class="swatch class">C</i> Class</span>
            <span><i class="swatch short"></i> Short break (not free)</span><span><i class="swatch unknown"></i> No schedule data</span></div>
          <table class="availability-table"><thead><tr><th>${entityName}</th><th>Day</th>
            <th><div class="axis"><span>${esc(prettyTime(start))}</span><span>${esc(prettyTime(toTime(toMinutes(start) + (toMinutes(end) - toMinutes(start)) / 2)))}</span><span>${esc(prettyTime(end))}</span></div>Availability</th>
          </tr></thead><tbody>${availabilityRows}</tbody></table>
        </section>`;
        const individualRoomAvailability = state.view === "rooms"
          ? `<section class="group-table room-report-list"><h2>Individual Availability by Room</h2>
              ${people.map((room) => `
                <section class="room-report">
                  <h3>${esc(room.name)}</h3>
                  ${selectedDays.map((day) => {
                    const intervals = sharedFreeIntervals([room], day, start, end);
                    const ranges = intervals.length
                      ? intervals.map((interval) => `<span class="range">${prettyTime(toTime(interval.start))}–${prettyTime(toTime(interval.end))}</span>`).join("")
                      : `<span class="none">No free slot longer than 10 minutes</span>`;
                    return `<div class="day"><h2>${esc(day)}</h2><div class="ranges">${ranges}</div></div>`;
                  }).join("")}
                </section>
              `).join("")}
            </section>`
          : "";
        const term = esc(window.TIMETABLE_DATA.term || "Timetable");
        const generatedAt = esc(new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(new Date()));
        const report = `<!doctype html>
          <html lang="en"><head><meta charset="utf-8"><title>Common Free Time - ${term}</title>
          <style>
            @page { size: A4 landscape; margin: 12mm; }
            * { box-sizing: border-box; }
            body { margin: 0; color: #17243b; font-family: "Segoe UI", Arial, sans-serif; font-size: 12px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            header { padding: 22px 24px; border-radius: 14px; background: linear-gradient(125deg, #24449d, #4777d9); color: #fff; }
            header .eyebrow { margin: 0 0 7px; color: #dce7ff; font-size: 10px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
            h1 { margin: 0; font-size: 25px; }
            header p { margin: 8px 0 0; color: #e8efff; }
            .meta { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 20px; }
            .meta span { padding: 6px 9px; border: 1px solid #dfe5ef; border-radius: 7px; color: #475569; font-size: 10px; }
            h2 { margin: 0 0 9px; font-size: 14px; }
            .faculty { margin: 0 0 20px; padding: 13px 15px; border: 1px solid #e2e8f0; border-radius: 10px; }
            ul { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 18px; margin: 0; padding-left: 18px; }
            li { padding-left: 2px; }
            li span { color: #64748b; font-size: 10px; }
            .availability { padding: 15px; border: 1px solid #cfe9d9; border-radius: 12px; background: #f5fbf7; }
            .day { display: grid; grid-template-columns: 58px 1fr; gap: 10px; padding: 10px 0; border-bottom: 1px solid #dcefe3; }
            .day:last-child { border-bottom: 0; }
            .day h2 { margin: 2px 0 0; color: #145b35; font-size: 12px; }
            .ranges { display: flex; flex-wrap: wrap; gap: 7px; }
            .range { padding: 7px 10px; border: 1px solid #c5e5d1; border-radius: 7px; background: #eaf7ef; color: #14633a; font-weight: 700; }
            .none { color: #64748b; font-size: 11px; }
            .warning { padding: 10px; border: 1px solid #f0d7a4; border-radius: 8px; background: #fff8e9; color: #76520d; line-height: 1.5; }
            .group-table { margin-top: 20px; }
            .group-table > h2 { margin-bottom: 8px; }
            .room-report { margin: 0 0 10px; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 9px; }
            .room-report h3 { margin: 0 0 3px; font-size: 12px; }
            .room-report .day { padding: 6px 0; }
            .table-legend { display: flex; flex-wrap: wrap; gap: 12px; margin: 0 0 8px; color: #64748b; font-size: 9px; }
            .table-legend span { display: inline-flex; align-items: center; gap: 4px; }
            .swatch { display: inline-grid; place-items: center; width: 17px; height: 17px; border: 1px solid #dfe5ec; border-radius: 4px; font-size: 9px; font-style: normal; font-weight: 800; }
            .swatch.free { background: #eaf7ef; color: #14633a; }
            .swatch.class { background: #e7ddff; color: #4b2b84; }
            .swatch.short { background: repeating-linear-gradient(135deg, #d6dde8 0 2px, #f1f3f7 2px 5px); }
            .swatch.unknown { background: #e9edf3; }
            .availability-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 9px; }
            .availability-table th, .availability-table td { padding: 6px 7px; border-bottom: 1px solid #e8ecf3; text-align: left; }
            .availability-table thead { display: table-header-group; }
            .availability-table thead th { background: #f3f6fb; color: #34445c; }
            .availability-table th:first-child { width: 24%; }
            .availability-table th:nth-child(2) { width: 7%; }
            .availability-table tbody th { font-size: 9px; }
            .availability-table tbody th small { display: block; margin-top: 2px; color: #64748b; font-size: 8px; font-weight: 400; }
            .axis { display: flex; justify-content: space-between; margin-bottom: 3px; color: #64748b; font-size: 8px; font-weight: 400; }
            .timeline { display: flex; width: 100%; height: 23px; overflow: hidden; border: 1px solid #e8ecf3; border-radius: 5px; background: #f1f3f7; }
            .time-segment { position: relative; min-width: 0; border-right: 1px solid #ffffffa8; }
            .time-segment.free { background: #eaf7ef; }
            .time-segment.class { background: #e7ddff; }
            .time-segment.unknown { background: #e9edf3; }
            .time-segment.short-gap { background: repeating-linear-gradient(135deg, #d6dde8 0 2px, #f1f3f7 2px 5px); }
            .segment-label { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #4b2b84; font-size: 9px; font-weight: 800; }
            .segment-label.availability-letter.free { color: #14633a; }
            .segment-label.availability-letter.class { color: #4b2b84; }
            .availability-table tr { break-inside: avoid; page-break-inside: avoid; }
            footer { margin-top: 20px; color: #64748b; font-size: 9px; text-align: center; }
            footer strong { display: block; margin-top: 5px; color: #34445c; font-size: 10px; letter-spacing: .03em; }
          </style></head><body>
          <header><p class="eyebrow">${entityName} timetable</p><h1>Common Free Time</h1>
            <p>${term} · Everyone listed below is free during these windows.</p></header>
          <div class="meta"><span>${people.length} ${people.length === 1 ? entityLabel : entityPlural}</span><span>${selectedDays.map(esc).join(", ")}</span><span>${esc(prettyTime(start))}–${esc(prettyTime(end))}</span><span>10-minute gaps excluded</span></div>
          <section class="faculty"><h2>Included ${entityName.toLowerCase()}</h2><ul>${entityList}</ul></section>
          ${state.view === "faculty" ? `<section class="availability"><h2>Shared availability</h2>${missingMessage}</section>` : ""}
          ${individualRoomAvailability}
          ${availabilityTable}
          <footer>Generated ${generatedAt} · Timetable Finder<strong>Designed by Muhammad Harris</strong></footer>
          </body></html>`;
        const reportWindow = window.open("", "_blank");
        if (!reportWindow) {
          toast("Allow pop-ups for this site to open the PDF print window.");
          return;
        }
        reportWindow.document.open();
        reportWindow.document.write(report);
        reportWindow.document.close();
        window.setTimeout(() => {
          if (reportWindow.closed) return;
          reportWindow.focus();
          reportWindow.print();
        }, 400);
      }

      function saveSubstituteAvailabilityPdf(absent, people, courses, wholeDay = false, classRows = [], reportDay = state.substituteDay, reportDateValue = state.substituteDate, wholeWeek = false) {
        const courseSummary = courses
          .map((course) => course.courseCode
            ? `${course.courseName} (${course.courseCode})`
            : course.courseName)
          .join(", ");
        const teachesSameCourseCount = people.filter((person) =>
          courses.length && teachesAnyCourse(person.id, courses)
        ).length;
        const availableClassCount = people.length - teachesSameCourseCount;
        const candidateRows = people.length
          ? people.map((person, index) => {
            const teachesCourse = teachesAnyCourse(person.id, courses);
            const courseStar = courses.length
              ? `<span class="star ${teachesCourse ? "golden" : "empty"}" aria-hidden="true">${teachesCourse ? "⭐" : "☆"}</span>`
              : "";
            return `<tr><td>${index + 1}</td><td>${courseStar}${esc(person.name)}</td><td>${esc(person.department)}</td></tr>`;
          }).join("")
          : `<tr><td colspan="3" class="empty">${wholeWeek ? "No faculty are free for all classes this week." : wholeDay ? "No faculty are free for all classes on this day." : "No confirmed substitute faculty are available for this slot."}</td></tr>`;
        const reportDate = reportDateValue ? meetingDateLabel(reportDateValue) : reportDay;
        const department = state.substituteScope === "all" ? "All departments" : `${state.substituteScope} department`;
        const generatedAt = esc(new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(new Date()));
        const term = esc(window.TIMETABLE_DATA.term || "Timetable");
        const report = `<!doctype html>
          <html lang="en"><head><meta charset="utf-8"><title>Substitute Faculty Availability - ${term}</title>
          <style>
            @page { size: A4 portrait; margin: 14mm; }
            * { box-sizing: border-box; }
            body { margin: 0; color: #17243b; font-family: "Segoe UI", Arial, sans-serif; font-size: 11px; }
            header { padding: 18px 20px; border-radius: 10px; background: #24449d; color: #fff; }
            header p { margin: 0 0 5px; color: #dce7ff; font-size: 9px; font-weight: 700; text-transform: uppercase; }
            h1 { margin: 0; font-size: 21px; }
            header small { display: block; margin-top: 6px; color: #e8efff; }
            .meta { display: flex; flex-wrap: wrap; gap: 7px; margin: 12px 0; }
            .meta span { padding: 5px 8px; border: 1px solid #dfe5ef; border-radius: 6px; color: #475569; font-size: 9px; }
            .summary { margin: 0 0 7px; padding: 10px; border: 1px solid #eee2bd; border-radius: 8px; background: #fffcf4; font-weight: 600; }
            .legend { display: flex; flex-wrap: wrap; gap: 14px; margin: 0 0 14px; color: #475569; font-size: 10px; }
            .legend span { display: inline-flex; align-items: center; gap: 5px; }
            .star { display: inline-block; margin-right: 5px; font-size: 13px; font-weight: 900; line-height: 1; }
            .star.golden { color: #d49a00; }
            .star.empty { color: #a6adb7; -webkit-text-stroke: .35px currentColor; }
            h2 { margin: 14px 0 7px; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { padding: 7px 8px; border-bottom: 1px solid #e8ecf3; text-align: left; }
            th { background: #f3f6fb; color: #34445c; font-size: 9px; }
            .empty { padding: 14px; color: #64748b; text-align: center; }
            footer { margin-top: 16px; color: #64748b; font-size: 9px; text-align: center; }
            footer strong { display: block; margin-top: 5px; color: #34445c; font-size: 10px; letter-spacing: .03em; }
          </style></head><body>
          <header><p>${term} · Substitute finder</p><h1>Find Substitute Faculty Availability</h1>
            <small>${esc(absent.name)} · ${esc(reportDate)} · ${wholeWeek
              ? `Available for all ${classRows.length} class${classRows.length === 1 ? "" : "es"} this week`
              : wholeDay
              ? `Available for all ${classRows.length} class${classRows.length === 1 ? "" : "es"}`
              : `${esc(prettyTime(state.substituteStart))}–${esc(prettyTime(state.substituteEnd))}`}</small>
          </header>
          <div class="meta"><span>Department: ${esc(department)}</span><span>${people.length} available faculty</span>${wholeDay || wholeWeek ? `<span>${classRows.length} absent-faculty classes</span>` : ""}</div>
          ${wholeDay || wholeWeek ? `<h2>Absent faculty classes</h2><table><thead><tr><th>Day</th><th>Course</th><th>Time</th><th>Room</th></tr></thead><tbody>${classRows.map((row) => `<tr><td>${esc(row.day)}</td><td>${esc(row.course)}</td><td>${esc(prettyTime(row.start))}–${esc(prettyTime(row.end))}</td><td>${esc(row.room)}</td></tr>`).join("")}</tbody></table>` : ""}
          <p class="summary">Total <strong>${people.length} faculty</strong> available <span>⭐ <strong>(${teachesSameCourseCount}) Same Course Faculty Available</strong> (other sections)</span> <span>☆️ <strong>(${availableClassCount}) Faculty Available to Engaged Class</strong> (${wholeWeek ? "free for all classes this week" : wholeDay ? "free for all classes today" : "free this slot"})</span></p>
          <h2>Available substitute faculty</h2>
          <table><thead><tr><th>#</th><th>Faculty</th><th>Department</th></tr></thead><tbody>${candidateRows}</tbody></table>
          <footer>Generated ${generatedAt} · Timetable Finder<strong>Designed by Muhammad Harris</strong></footer>
          </body></html>`;
        const reportWindow = window.open("", "_blank");
        if (!reportWindow) {
          toast("Allow pop-ups for this site to open the PDF print window.");
          return;
        }
        reportWindow.document.open();
        reportWindow.document.write(report);
        reportWindow.document.close();
        window.setTimeout(() => {
          if (reportWindow.closed) return;
          reportWindow.focus();
          reportWindow.print();
        }, 400);
      }

      function makeCard(person) {
        const { start, end } = range();
        const startMin = toMinutes(start);
        const endMin = toMinutes(end);
        const duration = Math.max(1, endMin - startMin);
        const selectedDays = [...state.selectedDays].sort((a, b) => days.indexOf(a) - days.indexOf(b));
        if (!selectedDays.length) selectedDays.push(days[0]);
        const matchingRows = combineDuplicateScheduleRows(
          selectedDays.flatMap((day) => classRowsFor(person.id, day))
        );
        const dayRowsByDay = selectedDays.map((day) => ({
          day,
          rows: classRowsFor(person.id, day).filter((row) =>
            toMinutes(row.end) > startMin && toMinutes(row.start) < endMin
          )
        }));
        const busyDays = dayRowsByDay.filter((item) => item.rows.length).length;
        const noSchedule = person.scheduledSlots === 0;
        const statusText = noSchedule
          ? "No scheduled slots"
          : busyDays
            ? selectedDays.length === 1 ? "Has classes" : `Classes ${busyDays}/${selectedDays.length} days`
            : `Free all ${selectedDays.length} days`;
        const initials = person.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
        const timelineRows = dayRowsByDay.map(({ day, rows }) =>
          `<div class="dayline"><span class="day-label">${esc(day)}</span>${timelineMarkup(rows, start, end, false, day, noSchedule)}</div>`
        ).join("");
        const roomFreeTimes = state.view === "rooms"
          ? dayRowsByDay.map(({ day }) => ({
            day,
            intervals: sharedFreeIntervals([person], day, start, end)
          }))
          : [];
        const roomAvailability = state.view === "rooms"
          ? `<section class="room-free-times" aria-label="Room available times">
              <h4>Available times</h4>
              ${roomFreeTimes.map(({ day, intervals }) => `
                <div class="room-free-day">
                  <strong>${esc(day)}</strong>
                  <div class="room-free-ranges">${intervals.length
                    ? intervals.map((interval) => `<span class="room-free-range">F ${prettyTime(toTime(interval.start))}–${prettyTime(toTime(interval.end))}</span>`).join("")
                    : `<span class="room-free-none">No free slot over 10 minutes</span>`}</div>
                </div>
              `).join("")}
            </section>`
          : "";
        const pills = matchingRows.length ? matchingRows.map((row) =>
          `<span class="class-pill" title="${esc(row.classIds.join(", "))}"><strong>${esc(row.day)} ${esc(prettyTime(row.start))}</strong> · <strong>${esc(row.courseCodes.join(" / "))}</strong> ${esc(row.course)}${state.view === "faculty" ? ` · ${esc(row.room)}` : ` · ${esc(row.name)}`}</span>`
        ).join("") : `<span class="class-pill">No classes in selected days</span>`;
        return `<article class="person-card">
          <div class="person-card-head">
            <div class="identity"><div class="avatar">${esc(initials)}</div><div><h3>${esc(person.name)}</h3><p>${state.view === "faculty" ? `${esc(person.department)} · ${person.portalMatched === false ? "No portal ID" : `Portal ID ${esc(person.id)}`}` : "Room schedule"}</p></div></div>
            <span class="status ${noSchedule ? "unknown" : busyDays ? "busy" : "free"}">${statusText}</span>
          </div>
          <div class="timeline-wrap">${timelineRows}<div class="axis"><span>${esc(prettyTime(start))}</span><span>${esc(prettyTime(toTime(startMin + duration / 2)))}</span><span>${esc(prettyTime(end))}</span></div></div>
          ${roomAvailability}
          <div class="class-list">${pills}</div>
        </article>`;
      }

      function availableSubstitutes(absentId, day, start, end, scope) {
        const absent = state.people.find((person) => person.id === absentId);
        if (!absent || !day || !start || !end || toMinutes(end) <= toMinutes(start)) return [];
        return state.people
          .filter((person) => person.id !== absentId)
          .filter((person) => scope === "all" || person.department === scope)
          .filter((person) => person.scheduledSlots !== 0)
          .filter((person) => !state.rows.some((row) =>
            row.id === person.id &&
            row.day === day &&
            toMinutes(row.start) < toMinutes(end) &&
            toMinutes(row.end) > toMinutes(start)
          ))
          .sort((a, b) => a.department.localeCompare(b.department) || a.name.localeCompare(b.name));
      }

      function availableSubstitutesForClasses(absentId, classRows, scope) {
        if (!classRows.length) return [];
        return state.people
          .filter((person) => person.id !== absentId)
          .filter((person) => scope === "all" || person.department === scope)
          .filter((person) => person.scheduledSlots !== 0)
          .filter((person) => classRows.every((classRow) => !state.rows.some((row) =>
            row.id === person.id &&
            row.day === classRow.day &&
            toMinutes(row.start) < toMinutes(classRow.end) &&
            toMinutes(row.end) > toMinutes(classRow.start)
          )))
          .sort((a, b) => a.department.localeCompare(b.department) || a.name.localeCompare(b.name));
      }

      function coursesForSubstituteClasses(classRows) {
        const courses = new Map();
        classRows.forEach((row) => {
          const courseName = String(row.course || "").trim();
          const codes = row.courseCodes?.length
            ? row.courseCodes
            : row.courseCode ? [row.courseCode] : [""];
          codes.forEach((code) => {
            const courseCode = String(code || "").trim();
            const key = `${courseCode.toLowerCase()}|${normalizedName(courseName)}`;
            if (!courses.has(key)) courses.set(key, { courseCode, courseName });
          });
        });
        return [...courses.values()];
      }

      function absentCoursesForSlot(absentId, day, start, end) {
        if (!absentId || !day || !start || !end || toMinutes(end) <= toMinutes(start)) return [];
        const courses = new Map();
        state.rows
          .filter((row) =>
            row.id === absentId &&
            row.day === day &&
            toMinutes(row.start) < toMinutes(end) &&
            toMinutes(row.end) > toMinutes(start) &&
            row.course
          )
          .forEach((row) => {
            const courseCode = String(row.courseCode || "").trim();
            const courseName = String(row.course || "").trim();
            const key = `${courseCode.toLowerCase()}|${normalizedName(courseName)}`;
            if (!courses.has(key)) courses.set(key, { courseCode, courseName });
          });
        return [...courses.values()];
      }

      function buildSubstituteAvailabilityResult(absentId, day, date, start, end, scope, requestId) {
        const courses = absentCoursesForSlot(absentId, day, start, end);
        const available = availableSubstitutes(absentId, day, start, end, scope);
        const candidateIds = courses.length
          ? [...available]
            .sort((a, b) =>
              Number(teachesAnyCourse(b.id, courses)) - Number(teachesAnyCourse(a.id, courses))
            )
            .map((person) => person.id)
          : available.map((person) => person.id);
        return { absentId, date, day, start, end, candidateIds, courses, requestId };
      }

      function completeSubstituteAvailabilityResults() {
        const results = [];
        if (state.substituteAbsenceId && state.substituteDay && state.substituteDate && state.substituteStart && state.substituteEnd) {
          results.push(buildSubstituteAvailabilityResult(
            state.substituteAbsenceId,
            state.substituteDay,
            state.substituteDate,
            state.substituteStart,
            state.substituteEnd,
            state.substituteScope,
            "primary"
          ));
        }
        state.substituteRequests.forEach((request) => {
          const absentId = request.facultyId || state.substituteAbsenceId;
          if (!absentId || !request.day || !request.date || !request.start || !request.end) return;
          results.push(buildSubstituteAvailabilityResult(
            absentId,
            request.day,
            request.date,
            request.start,
            request.end,
            request.scope || "all",
            request.id
          ));
        });
        return results;
      }

      function teachesAnyCourse(personId, courses) {
        return courses.some((course) => state.rows.some((row) =>
          row.id === personId &&
          (course.courseCode
            ? String(row.courseCode || "").trim() === course.courseCode
            : normalizedName(row.course) === normalizedName(course.courseName))
        ));
      }

      function renderSubstituteCandidateCards(people, courses = [], day = "", coverageRequest = null) {
        const requestId = coverageRequest?.requestId || "primary";
        const matchingRows = coverageRequest
          ? combineDuplicateScheduleRows(state.rows.filter((row) =>
            row.id === coverageRequest.absentId &&
            row.day === coverageRequest.day &&
            row.start === coverageRequest.start &&
            row.end === coverageRequest.end
          ))
          : [];
        const activeClass = state.rows.find((row) =>
          substituteQuickPickKey(row) === state.substituteActiveCourseKey &&
          row.id === coverageRequest?.absentId &&
          row.day === coverageRequest?.day &&
          row.start === coverageRequest?.start &&
          row.end === coverageRequest?.end
        );
        const classRow = activeClass || matchingRows[0];
        const classKey = classRow ? substituteQuickPickKey(classRow) : "";
        const canAssignSlot = state.substituteSearchMode === "custom" && Boolean(classKey);
        const hasFacultyWithoutClassesOnDay = Boolean(day) && people.some((person) =>
          !state.rows.some((row) => row.id === person.id && row.day === day)
        );
        const cards = people.map((person) => {
          const teachesCourse = teachesAnyCourse(person.id, courses);
          const hasClassesOnDay = day
            ? state.rows.some((row) => row.id === person.id && row.day === day)
            : true;
          const courseMarker = courses.length
            ? `<span class="substitute-course-star${teachesCourse ? " is-course-teacher" : ""}" title="${teachesCourse ? "Teaches Same Course (other sections)" : "Available to Engaged Class (free this slot)"}" aria-label="${teachesCourse ? "Teaches Same Course (other sections)" : "Available to Engaged Class (free this slot)"}">${teachesCourse ? "⭐" : "☆️"}</span>`
            : "";
          return `<article class="substitute-person${day && !hasClassesOnDay ? " no-classes-on-day" : ""}">
            <span class="substitute-person-details"><span class="substitute-name-line"><small class="substitute-department">${esc(person.department)}</small><span class="substitute-identity"><strong>${esc(person.name)}</strong></span></span><small class="substitute-person-status">${coverageRequest?.wholeDay ? "Free for all classes today" : "Available for this slot"}</small></span>
            <span class="substitute-card-actions">${courseMarker}
              <button class="substitute-card-view" type="button" data-substitute-detail-id="${esc(person.id)}" aria-label="View ${esc(person.name)}'s classes and free time">View</button>
              ${canAssignSlot ? `<button class="substitute-card-assign-slot" type="button" data-substitute-assign-slot="${esc(requestId)}" data-substitute-assign-slot-class-key="${esc(classKey)}" data-substitute-assign-slot-substitute-id="${esc(person.id)}">Assign Slot</button>` : ""}
            </span>
          </article>`;
        }).join("");
        return `${hasFacultyWithoutClassesOnDay
          ? `<p class="substitute-no-classes-legend" role="note"><span class="substitute-no-classes-legend-swatch" aria-hidden="true"></span>Light red indicate the faculty has no classes scheduled on this day.</p>`
          : ""}${cards}`;
      }

      function openSubstituteFacultyDetails(facultyId) {
        const person = state.people.find((item) => item.id === facultyId);
        if (!person) {
          toast("That faculty member is no longer available.");
          return;
        }

        const activeDay = state.substituteActiveClassesDay || state.substituteDay;
        const dayRows = combineDuplicateScheduleRows(state.rows
          .filter((row) => row.id === facultyId && row.day === activeDay)
          .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)));
        const dayStart = toMinutes("08:00");
        const leaveTime = expectedFacultyLeaveTime(facultyId, activeDay);
        const dayEnd = leaveTime ? toMinutes(leaveTime) : toMinutes("21:00");
        const busy = dayRows
          .map((row) => ({
            start: Math.max(dayStart, toMinutes(row.start)),
            end: Math.min(dayEnd, toMinutes(row.end))
          }))
          .filter((interval) => interval.end > interval.start)
          .sort((a, b) => a.start - b.start);
        const free = [];
        let cursor = dayStart;
        busy.forEach((interval) => {
          if (interval.start - cursor > 10) free.push({ start: cursor, end: interval.start });
          cursor = Math.max(cursor, interval.end);
        });
        if (dayEnd - cursor > 10) free.push({ start: cursor, end: dayEnd });

        el("substituteDetailsTitle").textContent = person.name;
        el("substituteDetailsMeta").textContent = `${person.department} · ${substituteDateLabel(state.substituteDate)} · Daily overview (8:00 am–${leaveTime ? prettyTime(leaveTime) : "9:00 pm"})`;
        const noClassNotice = dayRows.length ? "" : `<p class="substitute-no-class-notice">No class for today</p>`;
        el("substituteDetailsContent").innerHTML = `
          ${noClassNotice}
          <section class="substitute-day-section">
            <h3>Classes (${dayRows.length})</h3>
            ${dayRows.length
              ? `<div class="substitute-day-classes">${dayRows.map((row) => `
                  <article class="substitute-day-class">
                    <strong>${esc(prettyTime(row.start))}–${esc(prettyTime(row.end))}</strong>
                    <span><b>${esc(row.courseCodes.join(" / ") || "Class")}</b> · ${esc(row.course)}</span>
                    <small>${esc(row.room || "Room not listed")}</small>
                  </article>
                `).join("")}</div>`
              : `<p class="substitute-day-empty">No classes listed for this day.</p>`}
          </section>
          <section class="substitute-day-section">
            <h3>Free time (${free.length} slots)${leaveTime ? ` · Until ${esc(prettyTime(leaveTime))}` : ""}</h3>
            ${free.length
              ? `<div class="substitute-day-free">${free.map((interval) =>
                  `<span>${esc(prettyTime(toTime(interval.start)))}–${esc(prettyTime(toTime(interval.end)))}</span>`
                ).join("")}</div>`
              : `<p class="substitute-day-empty">No free time in this daily window.</p>`}
          </section>`;
        el("substituteDetailsDialog").classList.toggle("no-class", dayRows.length === 0);
        el("substituteDetailsDialog").classList.add("open");
        el("closeSubstituteDetails").focus();
      }

      function substituteFacultyMatches(query) {
        const normalizedQuery = normalizedName(query);
        const queries = normalizedQuery.split(",").map((item) => item.trim()).filter(Boolean);
        if (!queries.length) return state.people.slice().sort((a, b) => a.name.localeCompare(b.name)).slice(0, 12);
        return state.people
          .filter((person) => queries.some((item) =>
            normalizedName(person.name).includes(item) ||
            normalizedName(person.id).includes(item) ||
            normalizedName(person.department).includes(item) ||
            state.rows.some((row) =>
              row.id === person.id &&
              [row.courseCode, row.course, row.classId, row.room].some((value) =>
                normalizedName(value).includes(item)
              )
            )
          ))
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(0, 30);
      }

      function renderSubstituteFacultySuggestions(query = "") {
        const container = el("substituteAbsentSuggestions");
        const combobox = el("substituteAbsentFacultyPicker");
        if (!container || !combobox) return;
        const matches = substituteFacultyMatches(query);
        container.innerHTML = matches.length
          ? matches.map((person) => `
              <button class="faculty-suggestion" type="button" data-substitute-absent-id="${esc(person.id)}">
                <span>
                  <strong>${esc(person.name)}</strong>
                  <small>${esc(person.department)} · ID ${esc(person.id)}</small>
                </span>
              </button>
            `).join("")
          : `<div class="faculty-suggestion-empty">No faculty match this search.</div>`;
        container.hidden = false;
        combobox.classList.add("open");
        combobox.querySelector("input")?.setAttribute("aria-expanded", "true");
      }

      function renderRequestFacultySuggestions(requestId, query = "") {
        const container = el(`${requestId}-facultySuggestions`);
        const combobox = container?.closest("[data-substitute-request-faculty-picker]");
        if (!container || !combobox) return;
        const matches = substituteFacultyMatches(query);
        container.innerHTML = matches.length
          ? matches.map((person) => `
              <button class="faculty-suggestion" type="button" data-substitute-request-faculty-id="${esc(person.id)}" data-substitute-request-id="${esc(requestId)}">
                <span>
                  <strong>${esc(person.name)}</strong>
                  <small>${esc(person.department)} · ID ${esc(person.id)}</small>
                </span>
              </button>
            `).join("")
          : `<div class="faculty-suggestion-empty">No faculty match this search.</div>`;
        container.hidden = false;
        combobox.classList.add("open");
        combobox.querySelector("input")?.setAttribute("aria-expanded", "true");
      }

      function hideSubstituteFacultySuggestions() {
        const container = el("substituteAbsentSuggestions");
        const combobox = el("substituteAbsentFacultyPicker");
        if (container) container.hidden = true;
        if (combobox) {
          combobox.classList.remove("open");
          combobox.querySelector("input")?.setAttribute("aria-expanded", "false");
        }
      }

      function expectedFacultyLeaveTime(personId, day = "") {
        const scheduledEnds = state.rows
          .filter((row) => row.id === personId && row.end && (!day || row.day === day))
          .map((row) => row.end)
          .sort((a, b) => toMinutes(a) - toMinutes(b));
        if (!scheduledEnds.length) return "";
        const latestEnd = scheduledEnds[scheduledEnds.length - 1];
        const latestMinutes = toMinutes(latestEnd);
        if (latestMinutes >= toMinutes("18:00")) return "21:00";
        if (latestMinutes >= toMinutes("17:00")) return "17:30";
        return "16:30";
      }

      function renderSubstituteOverview() {
        if (state.substituteDate) state.substituteDay = meetingDay(state.substituteDate);
        if (!state.substituteAbsenceId && !state.substituteFormCleared) {
          const selectedId = [...state.selected][0];
          state.substituteAbsenceId = state.people.some((person) => person.id === selectedId)
            ? selectedId
            : "";
        }
        const absent = state.people.find((person) => person.id === state.substituteAbsenceId);
        const departments = [...new Set(state.people.map((person) => person.department).filter(Boolean))]
          .sort((a, b) => a.localeCompare(b));
        if (state.substituteScope === "same" || !["all", ...departments].includes(state.substituteScope)) {
          state.substituteScope = absent && departments.includes(absent.department) ? absent.department : "all";
        }
        const departmentOptions = [
          `<option value="all" ${state.substituteScope === "all" ? "selected" : ""}>All</option>`,
          ...departments.map((department) =>
            `<option value="${esc(department)}" ${state.substituteScope === department ? "selected" : ""}>${esc(department)}</option>`
          )
        ].join("");
        const departmentItems = [{ value: "all", label: "All" }, ...departments.map((department) => ({ value: department, label: department }))];
        const dayItems = [{ value: "", label: "Select day" }, ...days.map((day) => ({ value: day, label: day }))];
        const hasSearchCriteria = Boolean(
          absent && state.substituteDate && state.substituteStart && state.substituteEnd &&
          toMinutes(state.substituteEnd) > toMinutes(state.substituteStart)
        );
        const available = hasSearchCriteria ? availableSubstitutes(
          state.substituteAbsenceId,
          state.substituteDay,
          state.substituteStart,
          state.substituteEnd,
          state.substituteScope
        ) : [];
        const absentCourses = hasSearchCriteria
          ? absentCoursesForSlot(
            state.substituteAbsenceId,
            state.substituteDay,
            state.substituteStart,
            state.substituteEnd
          )
          : [];
        const orderedAvailable = absentCourses.length
          ? [...available].sort((a, b) =>
            Number(teachesAnyCourse(b.id, absentCourses)) - Number(teachesAnyCourse(a.id, absentCourses))
          )
          : available;
        const courseSummary = absentCourses
          .map((course) => course.courseCode
            ? `${course.courseName} (${course.courseCode})`
            : course.courseName)
          .join(", ");
        const scopeLabel = state.substituteScope === "all" ? "all departments" : `${state.substituteScope} department`;
        const activeDay = state.substituteActiveClassesDay || state.substituteDay;
        const activeRequest = state.substituteRequests.find((request) =>
          request.date && meetingDay(request.date) === activeDay
        );
        const activeDate = activeRequest?.date || (
          meetingDay(state.substituteDate) === activeDay ? state.substituteDate : dateForWeekday(activeDay)
        );
        const activeStart = activeRequest?.start || state.substituteStart;
        const activeEnd = activeRequest?.end || state.substituteEnd;
        const activeCourses = state.substituteAbsenceId && activeDay && activeStart && activeEnd
          ? absentCoursesForSlot(state.substituteAbsenceId, activeDay, activeStart, activeEnd)
          : [];
        const activeCourseSummary = activeCourses
          .map((course) => course.courseCode
            ? `${course.courseName} (${course.courseCode})`
            : course.courseName)
          .join(", ");
        const selectedFacultyCount = state.people.filter((person) => state.selected.has(person.id)).length;
        const quickPicksClosed = state.substituteQuickPicksClosed &&
          state.view === "faculty" && selectedFacultyCount === 1 && state.selectedDays.size === 1;
        const additionalRequests = state.substituteRequests.map((request) => {
          const requestDay = request.day || (request.date ? meetingDay(request.date) : "");
          const requestDayItems = dayItems;
          const idPrefix = `${request.id}-`;
          const requestFaculty = state.people.find((person) => person.id === request.facultyId);
          return `<div class="substitute-request-row" data-substitute-request-id="${esc(request.id)}">
            <div>
              <span class="substitute-request-field-label">Absent faculty</span>
              <div class="faculty-combobox substitute-faculty-combobox" data-substitute-request-faculty-picker="${esc(request.id)}">
                <input type="text" value="${esc(request.facultyQuery ?? requestFaculty?.name ?? "")}" maxlength="100" autocomplete="off" placeholder="Search faculty by name, ID or course" aria-controls="${esc(idPrefix)}facultySuggestions" aria-expanded="false" data-substitute-request-faculty-search="${esc(request.id)}">
                <button class="substitute-faculty-clear" type="button" data-substitute-request-faculty-clear="${esc(request.id)}" aria-label="Clear absent faculty" title="Clear">×</button>
                <div class="faculty-suggestions" id="${esc(idPrefix)}facultySuggestions" role="listbox" aria-label="Faculty matches" hidden></div>
              </div>
            </div>
            <div><span class="substitute-request-field-label">Day</span>${customSubstituteSelect(`${idPrefix}day`, "day", requestDayItems, requestDay, 'data-substitute-request-field="day"')}</div>
            <div class="substitute-department-field"><span class="substitute-request-field-label">Department</span>${customSubstituteSelect(`${idPrefix}scope`, "scope", departmentItems, request.scope || "all", 'data-substitute-request-field="scope"')}</div>
            <div class="substitute-request-row-actions">
              <button class="button small substitute-request-clear" type="button" data-clear-substitute-request="${esc(request.id)}">Clear</button>
              <button class="button small substitute-request-remove" type="button" data-remove-substitute-request="${esc(request.id)}" aria-label="Remove this faculty request">Remove</button>
            </div>
            ${renderSubstituteRequestClasses(request)}
            ${renderSubstituteAvailabilityResult(state.substituteMultiDayResults.find((result) => result.requestId === request.id))}
          </div>`;
        }).join("");
        const searchModeButtons = `
          <div class="substitute-search-mode" aria-label="Substitute search mode">
            <button class="substitute-search-mode-button${state.substituteSearchMode === "simple" ? " active" : ""}" type="button" data-substitute-search-mode="simple">Simple Search</button>
            <button class="substitute-search-mode-button${state.substituteSearchMode === "custom" ? " active" : ""}" type="button" data-substitute-search-mode="custom">Custom Search</button>
          </div>`;
        const absentFacultyField = `
            <div>
              <label class="dialog-label" for="substituteAbsentFaculty">Absent faculty</label>
              <div class="faculty-combobox substitute-faculty-combobox" id="substituteAbsentFacultyPicker">
                <input id="substituteAbsentFaculty" name="absentFaculty" type="text" value="${esc(absent?.name || "")}" maxlength="100" autocomplete="off" placeholder="Search faculty by name, ID or course" aria-controls="substituteAbsentSuggestions" aria-expanded="false" required>
                <input id="substituteAbsentFacultyId" type="hidden" value="${esc(state.substituteAbsenceId)}">
                <button class="substitute-faculty-clear" id="substituteAbsentFacultyClear" type="button" aria-label="Clear absent faculty" title="Clear">×</button>
                <div class="faculty-suggestions" id="substituteAbsentSuggestions" role="listbox" aria-label="Faculty matches" hidden></div>
              </div>
            </div>`;
        const customForm = `
            <div class="substitute-request-row substitute-primary-request-row">
              ${absentFacultyField}
              <div><label class="dialog-label" for="substituteDayView">Day</label>${customSubstituteSelect("substituteDayView", "day", dayItems, state.substituteDay)}</div>
              <div class="substitute-department-field">
                <label class="dialog-label" for="substituteScopeView">Department</label>
                ${customSubstituteSelect("substituteScopeView", "scope", departmentItems, state.substituteScope)}
              </div>
              <div class="substitute-form-actions substitute-request-row-actions">
                <button class="button small substitute-clear-all" id="clearSubstituteFields" type="button">Clear</button>
                <button class="button primary substitute-search" type="submit"><span>Search</span><span>Available Faculty</span></button>
              </div>
              ${renderSubstituteRequestClasses({
                id: "primary",
                facultyId: state.substituteAbsenceId,
                day: state.substituteDay,
                date: state.substituteDate,
                start: state.substituteStart,
                end: state.substituteEnd
              })}
              ${renderSubstituteAvailabilityResult(state.substituteMultiDayResults.find((result) => result.requestId === "primary"))}
            </div>
            <div class="substitute-additional-days">
              ${additionalRequests ? "" : `<div class="substitute-additional-days-head">${state.substituteClassesHidden || state.substituteClassesCleared ? `<button class="button small substitute-show-courses" type="button" id="substituteShowCourses">Show Course Again</button>` : ""}<button class="button small" id="substituteAddDay" type="button">+ Add another faculty</button></div>`}
              ${additionalRequests}
              ${additionalRequests ? `<div class="substitute-additional-days-head">${state.substituteClassesHidden || state.substituteClassesCleared ? `<button class="button small substitute-show-courses" type="button" id="substituteShowCourses">Show Course Again</button>` : ""}<button class="button small" id="substituteAddDay" type="button">+ Add another faculty</button></div>` : ""}
            </div>`;
        return `<section class="substitute-overview">
          ${searchModeButtons}
          <form class="substitute-overview-form substitute-mode-${state.substituteSearchMode}" id="substituteOverviewForm">
            ${state.substituteSearchMode === "simple" ? `
              ${absentFacultyField}
              <div class="substitute-form-actions substitute-simple-actions">
                <button class="button small substitute-clear-all" id="clearSubstituteFields" type="button">Clear</button>
                <button class="button primary substitute-search" type="submit"><span>Search</span><span>Available Faculty</span></button>
              </div>
              <div class="substitute-additional-days substitute-simple-classes">
                ${renderSubstituteQuickPicks()}
              </div>
            ` : customForm}
          </form>
        </section>`;
      }

      function renderResults() {
        el("cards").closest(".results").classList.toggle("substitute-view", state.layout === "substitute");
        const selected = currentOptions().filter((person) => state.selected.has(person.id));
        const free = selected.filter((person) => !hasClassesInRange(person));
        const available = state.freeOnly ? free : selected;
        const selectedDays = [...state.selectedDays];
        const { start, end } = range();
        const dayLabel = selectedDays.length === 1 ? selectedDays[0] : selectedDays.length === days.length ? "Whole week" : `${selectedDays.length} days`;
        const availabilityTitle = state.layout === "substitute"
          ? "Find Substitute Faculty Availability"
          : state.layout === "group"
            ? `${state.view === "faculty" ? "Faculty" : "Room"} Availability Table`
            : `${state.view === "faculty" ? "Faculty" : "Room"} availability`;
        const groupSelect = el("groupSelect");
        const groupName = state.view === "faculty" && groupSelect.value
          ? groupSelect.options[groupSelect.selectedIndex].textContent.trim()
          : "";
        el("resultsGroupName").textContent = groupName;
        el("resultsGroupName").hidden = !groupName;
        el("resultsTitle").textContent = availabilityTitle;
        el("resultsMeta").textContent = state.layout === "substitute"
          ? `Find a substitute by absent faculty, day and exact class time`
          : `${state.freeOnly ? `${free.length} free shown · ${selected.length} selected` : `${selected.length} selected · ${free.length} free`} · ${dayLabel} · ${prettyTime(start)}–${prettyTime(end)}`;
        const info = window.TIMETABLE_DATA;
        el("subtitle").textContent = state.dataLabel === "FOC Fall 2026"
          ? `${info.term} · ${state.people.length} faculty · ${state.rows.length} classes`
          : `Timetable Finder · ${state.dataLabel}`;
        el("freeOnly").checked = state.freeOnly;
        el("freeOnly").closest("label").hidden = state.layout === "substitute";
        if (state.layout === "substitute") {
          el("cards").innerHTML = renderSubstituteOverview();
        } else if (!available.length && selected.length && state.freeOnly) {
          el("cards").innerHTML = `<div class="empty-state"><h3>No one is free in this time window</h3><p>Try a different day or time, or turn off “Free only”.</p></div>`;
        } else if (!available.length) {
          el("cards").innerHTML = `<div class="empty-state"><h3>No ${state.view === "faculty" ? "faculty" : "rooms"} selected</h3><p>Choose one or more ${state.view === "faculty" ? "people" : "rooms"} from the list to see their timetable.</p></div>`;
        } else if (state.layout === "group") {
          const selectedEntities = state.view === "faculty"
            ? state.people.filter((person) => state.selected.has(person.id))
            : roomOptions().filter((room) => state.selected.has(room.id));
          el("cards").innerHTML = renderGroupTable(available, start, end, selectedEntities);
        } else {
          el("cards").innerHTML = `${renderScheduleLegend()}${available.map(makeCard).join("")}`;
        }
        updateUrl();
      }

      function render() {
        renderDays();
        renderPeriods();
        renderPeople();
        renderResults();
        const csCount = state.people.filter((person) => person.department.toLowerCase() === "cs").length;
        const seCount = state.people.filter((person) => person.department.toLowerCase() === "se").length;
        const matchedCount = state.people.filter((person) => person.portalMatched !== false).length;
        el("footerNote").textContent = state.dataLabel === "FOC Fall 2026"
          ? `${window.TIMETABLE_DATA.term} · CS ${csCount} faculty · SE ${seCount} faculty · ${matchedCount} matched portal IDs`
          : "Imported file data is processed in this browser.";
        document.querySelectorAll("[data-view]").forEach((button) => {
          button.classList.toggle("active", button.dataset.view === state.view && state.layout === "cards");
        });
        document.querySelectorAll("[data-layout]").forEach((button) => {
          button.classList.toggle("active", button.dataset.layout === state.layout);
        });
      }

      function updateUrl() {
        const url = new URL(window.location.href);
        url.searchParams.set("d", String(days.indexOf([...state.selectedDays][0] || "Mon")));
        url.searchParams.set("w", [...state.selectedDays].join(",").toLowerCase());
        url.searchParams.set("t", state.view === "faculty" ? "fac" : "room");
        url.searchParams.set("p", state.period);
        if (state.layout === "group" || state.layout === "substitute") url.searchParams.set("layout", state.layout);
        else url.searchParams.delete("layout");
        if (state.freeOnly) url.searchParams.set("free", "1");
        else url.searchParams.delete("free");
        if (state.period === "custom") {
          url.searchParams.set("from", state.customStart);
          url.searchParams.set("to", state.customEnd);
        } else {
          url.searchParams.delete("from");
          url.searchParams.delete("to");
        }
        const prefix = state.view === "faculty" ? "f" : "r";
        url.searchParams.set(prefix, [...state.selected].join(","));
        url.searchParams.delete(prefix === "f" ? "r" : "f");
        window.history.replaceState({}, "", url);
      }

      function readUrl() {
        const params = new URLSearchParams(window.location.search);
        const dayIndex = Number(params.get("d"));
        if (Number.isInteger(dayIndex) && days[dayIndex]) state.selectedDays = new Set([days[dayIndex]]);
        const dayParam = params.get("w");
        if (dayParam && dayParam !== "all") {
          const parsed = dayParam.split(",").map((day) => days.find((item) => item.toLowerCase() === day.toLowerCase())).filter(Boolean);
          if (parsed.length) state.selectedDays = new Set(parsed);
        } else if (dayParam === "all" && !params.has("d")) {
          state.selectedDays = new Set(days);
        }
        const type = params.get("t");
        if (type === "room" || type === "rooms") state.view = "rooms";
        const layout = params.get("layout");
        state.layout = ["group", "substitute"].includes(layout) ? layout : "cards";
        if (state.layout === "substitute") state.view = "faculty";
        const period = params.get("p");
        if (periods.some((item) => item.id === period)) state.period = period;
        state.freeOnly = params.get("free") === "1";
        if (params.get("from")) state.customStart = params.get("from");
        if (params.get("to")) state.customEnd = params.get("to");
        const prefix = state.view === "faculty" ? "f" : "r";
        const ids = (params.get(prefix) || "").split(",").filter(Boolean);
        const availableIds = state.view === "faculty"
          ? state.people.map((person) => person.id)
          : [...new Set(state.rows.map((row) => row.room).filter(Boolean))];
        state.selected = params.has(prefix)
          ? new Set(ids.filter((id) => availableIds.includes(id)))
          : state.view === "faculty" ? new Set() : new Set(availableIds);
      }

      function setSelected(ids, preserveSavedGroup = false) {
        if (!preserveSavedGroup) el("groupSelect").value = "";
        state.selected = new Set(ids);
        state.groupTableFacultyIds = new Set(state.selected);
        renderPeople();
        renderResults();
        el("selectionCount").textContent = `${state.selected.size} selected`;
        pulseSaveGroupButton();
      }

      function normalizedName(value) {
        return String(value || "").toLowerCase().replace(/\s+/g, " ").trim();
      }

      function substituteDateLabel(dateValue) {
        if (!dateValue) return "";
        const [year, month, day] = dateValue.split("-").map(Number);
        if (!year || !month || !day) return "";
        const dayName = meetingDay(dateValue);
        return `${dayName} ${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`;
      }

      function substituteMonthDayLabel(dateValue) {
        if (!dateValue) return "";
        const [year, month, day] = dateValue.split("-").map(Number);
        if (!year || !month || !day) return "";
        const monthName = new Intl.DateTimeFormat("en", { month: "short" }).format(new Date(year, month - 1, day));
        return `${monthName} - ${meetingDay(dateValue)} ${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`;
      }

      function substituteDatesForDay(dayName, selectedDate = "") {
        const dayIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(dayName);
        if (dayIndex < 0) return [];
        const dates = [];
        const start = new Date();
        start.setHours(12, 0, 0, 0);
        for (let offset = 0; offset < 84; offset += 1) {
          const date = new Date(start);
          date.setDate(start.getDate() + offset);
          if (date.getDay() === dayIndex) dates.push(localDateValue(date));
        }
        if (selectedDate && meetingDay(selectedDate) === dayName && !dates.includes(selectedDate)) dates.unshift(selectedDate);
        return dates;
      }

      function nearestSubstituteDate(dayName) {
        return substituteDatesForDay(dayName)[0] || "";
      }

      function substituteDayOptions(selectedDay) {
        return days.map((day) => `<option value="${esc(day)}" ${day === selectedDay ? "selected" : ""}>${esc(day)}</option>`).join("");
      }

      function substituteDateOptions(dayName, selectedDate) {
        const dates = substituteDatesForDay(dayName, selectedDate);
        return dates.map((date) =>
          `<option value="${esc(date)}" ${date === selectedDate ? "selected" : ""}>${esc(substituteDateLabel(date))}</option>`
        ).join("");
      }

      function customSubstituteSelect(id, name, items, selectedValue, dataset = "") {
        const selected = items.find((item) => item.value === selectedValue) || items[0];
        const options = items.map((item) =>
          `<option value="${esc(item.value)}" ${item.value === selectedValue ? "selected" : ""}>${esc(item.label)}</option>`
        ).join("");
        const menuItems = items.map((item) => `
          <button class="substitute-custom-option${item.value === selectedValue ? " selected" : ""}" type="button"
            role="option" data-substitute-custom-option="${esc(id)}" data-value="${esc(item.value)}"
            aria-selected="${item.value === selectedValue ? "true" : "false"}">
            <span>${esc(item.label)}</span>${item.value === selectedValue ? `<span class="substitute-custom-option-check" aria-hidden="true">✓</span>` : ""}
          </button>
        `).join("");
        return `<div class="substitute-custom-select" data-substitute-custom="${esc(id)}">
          <button class="substitute-custom-trigger" id="${esc(id)}Trigger" type="button" role="combobox"
            aria-haspopup="listbox" aria-expanded="false" aria-controls="${esc(id)}Menu"
            data-substitute-custom-trigger="${esc(id)}">
            <span data-substitute-custom-label>${esc(selected?.label || "")}</span>
            <span class="substitute-custom-chevron" aria-hidden="true"></span>
          </button>
          <select id="${esc(id)}" name="${esc(name)}" ${dataset} hidden>${options}</select>
          <div class="substitute-custom-menu" id="${esc(id)}Menu" role="listbox" data-substitute-custom-menu="${esc(id)}" hidden>${menuItems}</div>
        </div>`;
      }

      function dateForWeekday(day) {
        const targetIndex = days.indexOf(day);
        if (targetIndex < 0) return "";
        const date = new Date();
        const currentIndex = (date.getDay() + 6) % 7;
        date.setDate(date.getDate() + ((targetIndex - currentIndex + 7) % 7));
        return localDateValue(date);
      }

      function openFacultyEditor(id) {
        const person = state.people.find((item) => item.id === id);
        if (!person) {
          toast("That faculty member is no longer available.");
          return;
        }
        el("facultyOriginalId").value = person.id;
        el("facultyEditName").value = person.name;
        el("facultyEditId").value = person.id;
        const departments = [...new Set(["CS", "SE", person.department])];
        el("facultyEditDepartment").innerHTML = departments.map((department) =>
          `<option value="${esc(department)}">${esc(department)}</option>`
        ).join("");
        el("facultyEditDepartment").value = person.department;
        el("facultyDialog").classList.add("open");
        el("facultyEditName").focus();
      }

      function courseTransferGroupKey(row) {
        return `${String(row.courseCode || "").trim().toLowerCase()}|${normalizedName(row.course)}|${normalizedName(row.classId)}`;
      }

      function courseTransferGroups(facultyId) {
        const courses = new Map();
        state.rows.filter((row) => row.id === facultyId).forEach((row) => {
          const key = courseTransferGroupKey(row);
          let course = courses.get(key);
          if (!course) {
            course = {
              key,
              code: String(row.courseCode || "").trim(),
              name: String(row.course || "").trim(),
              section: String(row.classId || "").trim(),
              rows: []
            };
            courses.set(key, course);
          }
          course.rows.push(row);
        });
        return [...courses.values()].map((course) => ({
          ...course,
          scheduleRows: combineDuplicateScheduleRows(course.rows)
            .sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day) || a.start.localeCompare(b.start) || a.end.localeCompare(b.end)),
          classCount: new Set(course.rows.map((row) => row.classId).filter(Boolean)).size || course.rows.length
        })).sort((a, b) =>
          a.code.localeCompare(b.code) || a.name.localeCompare(b.name) || a.section.localeCompare(b.section)
        );
      }

      function courseTransferCandidates(course, allCourses) {
        const assignedRowsByFaculty = new Map();
        allCourses.forEach((otherCourse) => {
          const facultyId = courseTransferAssignments.get(otherCourse.key);
          if (!facultyId || otherCourse.key === course.key) return;
          assignedRowsByFaculty.set(facultyId, [
            ...(assignedRowsByFaculty.get(facultyId) || []),
            ...otherCourse.rows
          ]);
        });
        return state.people
          .filter((person) => person.id !== courseTransferFacultyId && person.scheduledSlots !== 0)
          .filter((person) => !course.rows.some((classRow) =>
            state.rows.some((row) =>
              row.id === person.id &&
              row.day === classRow.day &&
              toMinutes(row.start) < toMinutes(classRow.end) &&
              toMinutes(row.end) > toMinutes(classRow.start)
            )
          ))
          .filter((person) => !(assignedRowsByFaculty.get(person.id) || []).some((assignedRow) =>
            course.rows.some((classRow) =>
              assignedRow.day === classRow.day &&
              toMinutes(assignedRow.start) < toMinutes(classRow.end) &&
              toMinutes(assignedRow.end) > toMinutes(classRow.start)
            )
          ))
          .sort((a, b) =>
            Number(teachesAnyCourse(b.id, [{ courseCode: course.code, courseName: course.name }])) -
              Number(teachesAnyCourse(a.id, [{ courseCode: course.code, courseName: course.name }])) ||
            a.department.localeCompare(b.department) ||
            a.name.localeCompare(b.name)
          );
      }

      function renderCourseTransferFacultySuggestions(query = "") {
        const combobox = el("courseTransferFacultyPicker");
        const input = el("courseTransferFacultySearch");
        const container = el("courseTransferFacultySuggestions");
        const normalizedQuery = normalizedName(query);
        const matches = courseTransferDepartures
          .filter((person) => !normalizedQuery || [
            person.name,
            person.department,
            person.id
          ].some((value) => normalizedName(value).includes(normalizedQuery)))
          .slice(0, normalizedQuery ? 30 : 12);
        container.innerHTML = matches.length
          ? matches.map((person) => `
              <button class="faculty-suggestion" type="button" data-course-transfer-faculty-id="${esc(person.id)}">
                <span>
                  <strong>${esc(person.name)}</strong>
                  <small>${esc(person.department)} · ID ${esc(person.id)}</small>
                </span>
              </button>
            `).join("")
          : `<div class="faculty-suggestion-empty">No faculty match this search.</div>`;
        container.hidden = false;
        combobox.classList.add("open");
        input.setAttribute("aria-expanded", "true");
      }

      function hideCourseTransferFacultySuggestions() {
        el("courseTransferFacultySuggestions").hidden = true;
        el("courseTransferFacultyPicker").classList.remove("open");
        el("courseTransferFacultySearch").setAttribute("aria-expanded", "false");
      }

      function selectCourseTransferFaculty(facultyId) {
        const person = courseTransferDepartures.find((item) => item.id === facultyId);
        if (!person) {
          toast("That faculty member is no longer available.");
          return;
        }
        courseTransferFacultyId = person.id;
        el("courseTransferFaculty").value = person.id;
        el("courseTransferFacultySearch").value = person.name;
        courseTransferAssignments.clear();
        el("courseTransferError").hidden = true;
        hideCourseTransferFacultySuggestions();
        renderCourseTransferCourses();
        el("courseTransferFacultySearch").focus();
        hideCourseTransferFacultySuggestions();
      }

      function renderCourseTransferCourses(focusCourseKey = "") {
        const courses = courseTransferGroups(courseTransferFacultyId);
        const container = el("courseTransferCourses");
        const saveButton = el("saveCourseTransfer");
        if (!courseTransferFacultyId) {
          container.innerHTML = `<p>Select a departing faculty member to load their courses.</p>`;
          saveButton.disabled = true;
          return;
        }
        if (!courses.length) {
          container.innerHTML = `<p>This faculty member has no timetable courses to reassign.</p>`;
          saveButton.disabled = true;
          return;
        }
        container.innerHTML = courses.map((course) => {
          const candidates = courseTransferCandidates(course, courses);
          const selectedId = courseTransferAssignments.get(course.key) || "";
          const slots = [...new Set(course.scheduleRows.map((row) =>
            `${row.day} ${prettyTime(row.start)}–${prettyTime(row.end)}`
          ))].join(" · ");
          const courseLabel = [course.code, course.name].filter(Boolean).join(" · ");
          const sectionLabel = course.section
            ? `Section ${course.section}`
            : `${course.classCount} section${course.classCount === 1 ? "" : "s"}`;
          return `<div class="course-transfer-course">
            <div class="course-transfer-course-info">
              <strong>${esc(courseLabel || "Untitled course")}</strong>
              <small>${esc(sectionLabel)} · ${esc(slots)}</small>
            </div>
            <select data-course-transfer-assignment="${esc(course.key)}" aria-label="Replacement faculty for ${esc(courseLabel)}" required>
              <option value="" ${selectedId ? "" : "selected"} disabled>${candidates.length ? "Select replacement faculty" : "No conflict-free faculty available"}</option>
              ${candidates.map((person) =>
                `<option value="${esc(person.id)}" ${person.id === selectedId ? "selected" : ""}>${esc(person.name)} · ${esc(person.department)}</option>`
              ).join("")}
            </select>
          </div>`;
        }).join("");
        saveButton.disabled = courses.some((course) => !courseTransferAssignments.has(course.key));
        if (focusCourseKey) {
          const focusSelect = [...container.querySelectorAll("[data-course-transfer-assignment]")]
            .find((select) => select.dataset.courseTransferAssignment === focusCourseKey);
          focusSelect?.focus();
        }
      }

      function openCourseTransferDialog() {
        try {
          courseTransferDepartures = state.people
            .filter((person) => state.rows.some((row) => row.id === person.id))
            .sort((a, b) => a.name.localeCompare(b.name));
          if (!courseTransferDepartures.length) {
            toast("No faculty with timetable courses are available to reassign.");
            return;
          }
          courseTransferFacultyId = "";
          courseTransferAssignments = new Map();
          el("courseTransferFaculty").value = "";
          el("courseTransferFacultySearch").value = "";
          el("courseTransferError").hidden = true;
          renderCourseTransferCourses();
          el("courseTransferDialog").classList.add("open");
          el("courseTransferFacultySearch").focus();
        } catch (error) {
          console.error("Could not open course reassignment", error);
          toast(error.message || "Could not load faculty courses for reassignment.");
        }
      }

      function saveCourseTransfer(event) {
        event.preventDefault();
        const errorMessage = el("courseTransferError");
        errorMessage.hidden = true;
        try {
          const departing = state.people.find((person) => person.id === courseTransferFacultyId);
          if (!departing) throw new Error("Select a departing faculty member.");
          const courses = courseTransferGroups(departing.id);
          if (!courses.length) throw new Error("This faculty member has no timetable courses to reassign.");
          for (const course of courses) {
            const replacementId = courseTransferAssignments.get(course.key);
            const replacement = state.people.find((person) => person.id === replacementId);
            if (!replacement || !courseTransferCandidates(course, courses).some((person) => person.id === replacement.id)) {
              throw new Error(`Choose a conflict-free replacement for ${course.name || course.code}.`);
            }
          }

          const replacementByCourse = new Map(courses.map((course) => [
            course.key,
            state.people.find((person) => person.id === courseTransferAssignments.get(course.key))
          ]));
          const nextRows = state.rows.map((row) => {
            if (row.id !== departing.id) return row;
            const replacement = replacementByCourse.get(courseTransferGroupKey(row));
            if (!replacement) throw new Error(`Could not find the replacement for ${row.course}.`);
            return { ...row, id: replacement.id, name: replacement.name, department: replacement.department };
          });
          const nextPeople = state.people
            .filter((person) => person.id !== departing.id)
            .map((person) => {
              const updated = { ...person };
              const assignedRows = nextRows.filter((row) => row.id === person.id);
              updated.scheduledSlots = assignedRows.length;
              updated.distinctClasses = new Set(assignedRows.map((row) => row.classId).filter(Boolean)).size;
              return updated;
            });
          const nextGroups = readSavedGroups().map((group) => ({
            ...group,
            ids: group.ids.filter((id) => id !== departing.id)
          }));
          const nextSnapshot = {
            rows: nextRows,
            people: nextPeople,
            dataLabel: state.dataLabel,
            manualEntryCount: state.manualEntryCount
          };
          const replacementCount = new Set(courseTransferAssignments.values()).size;
          if (!window.confirm(
            `Reassign ${courses.length} course${courses.length === 1 ? "" : "s"} from ${departing.name} to ${replacementCount} faculty member${replacementCount === 1 ? "" : "s"} and remove ${departing.name} from the faculty list?`
          )) return;
          const previousGroups = localStorage.getItem("timetable-groups");
          try {
            localStorage.setItem("timetable-groups", JSON.stringify(nextGroups));
            localStorage.setItem("timetable-user-schedule", JSON.stringify(nextSnapshot));
          } catch (error) {
            try {
              if (previousGroups === null) localStorage.removeItem("timetable-groups");
              else localStorage.setItem("timetable-groups", previousGroups);
            } catch (rollbackError) {
              console.error("Could not restore saved faculty groups after a failed course reassignment", rollbackError);
            }
            throw error;
          }

          applyTimetableSnapshot(nextSnapshot);
          state.selected.delete(departing.id);
          state.selectedByView.faculty.delete(departing.id);
          state.groupTableFacultyIds.delete(departing.id);
          el("groupSelect").value = "";
          if (state.substituteAbsenceId === departing.id) {
            state.substituteAbsenceId = "";
            state.substituteDay = "";
            state.substituteDate = "";
            state.substituteStart = "";
            state.substituteEnd = "";
          }
          state.substituteRequests.forEach((request) => {
            if (request.facultyId === departing.id) {
              request.facultyId = "";
              request.facultyQuery = "";
              request.start = "";
              request.end = "";
            }
          });
          state.substituteResults = [];
          state.substituteMultiDayResults = [];
          state.collapsedSubstituteResults.clear();
          const courseCount = courses.length;
          el("courseTransferDialog").classList.remove("open");
          render();
          toast(`${courseCount} course${courseCount === 1 ? "" : "s"} reassigned from ${departing.name} to ${replacementCount} faculty member${replacementCount === 1 ? "" : "s"}.`);
        } catch (error) {
          console.error("Could not reassign faculty courses", error);
          errorMessage.textContent = error.message || "Could not reassign these courses.";
          errorMessage.hidden = false;
        }
      }

      function saveFacultyChanges(event) {
        event.preventDefault();
        try {
          const originalId = el("facultyOriginalId").value;
          const person = state.people.find((item) => item.id === originalId);
          if (!person) throw new Error("That faculty member is no longer available.");
          const id = el("facultyEditId").value.trim();
          const name = el("facultyEditName").value.trim();
          const department = el("facultyEditDepartment").value;
          if (!id || !name || !department) throw new Error("Enter a faculty name, department, and ID.");
          if (state.people.some((item) => item.id !== originalId && item.id.toLowerCase() === id.toLowerCase())) {
            throw new Error("That Faculty ID is already in use.");
          }

          if (id !== originalId) {
            const groups = readSavedGroups().map((group) => ({
              ...group,
              ids: [...new Set(group.ids.map((memberId) => memberId === originalId ? id : memberId))]
            }));
            localStorage.setItem("timetable-groups", JSON.stringify(groups));
          }

          person.id = id;
          person.name = name;
          person.department = department;
          if (id !== originalId) person.portalMatched = /^\d+$/.test(id);
          state.rows.forEach((row) => {
            if (row.id === originalId) {
              row.id = id;
              row.name = name;
              row.department = department;
            }
          });
          if (state.selected.delete(originalId)) state.selected.add(id);
          state.people.sort((a, b) => a.name.localeCompare(b.name));
          state.query = "";
          el("searchInput").value = "";
          el("facultyDialog").classList.remove("open");
          render();
          const saved = saveTimetableSnapshot();
          toast(saved
            ? `${name}'s faculty details were updated.`
            : "Faculty details were updated for this session, but could not be saved in this browser.");
        } catch (error) {
          console.error("Could not update faculty", error);
          toast(error.message || "Could not update this faculty member.");
        }
      }

      function deleteFaculty(id) {
        try {
          const person = state.people.find((item) => item.id === id);
          if (!person) throw new Error("That faculty member is no longer available.");
          const removedRows = state.rows.filter((row) => row.id === id);
          const entryCount = removedRows.length;
          if (!window.confirm(`Delete ${person.name} and all ${entryCount} timetable ${entryCount === 1 ? "entry" : "entries"}? This also removes them from saved groups.`)) return;

          const groups = readSavedGroups().map((group) => ({
            ...group,
            ids: group.ids.filter((memberId) => memberId !== id)
          }));
          localStorage.setItem("timetable-groups", JSON.stringify(groups));
          state.people = state.people.filter((item) => item.id !== id);
          state.rows = state.rows.filter((row) => row.id !== id);
          state.manualEntryCount = Math.max(0, state.manualEntryCount - removedRows.filter((row) => row.manuallyAdded === true).length);
          state.selected.delete(id);
          render();
          const saved = saveTimetableSnapshot();
          toast(saved
            ? `Deleted ${person.name} and removed ${entryCount} timetable ${entryCount === 1 ? "entry" : "entries"}.`
            : "Faculty and timetable entries were removed for this session, but could not be saved in this browser.");
        } catch (error) {
          console.error("Could not delete faculty", error);
          toast(error.message || "Could not delete this faculty member.");
        }
      }

      function openEntryDialog() {
        el("entryForm").reset();
        el("newFacultyFields").hidden = true;
        el("newFacultyId").required = false;
        el("newFacultyDepartment").required = false;
        el("entryFacultyId").value = "";
        customFacultyConfirmed = false;
        hideEntryFacultySuggestions();
        el("entryDialog").classList.add("open");
        el("entryFaculty").focus();
      }

      function toggleNewFacultyFields() {
        const enteredName = el("entryFaculty").value.trim().toLowerCase();
        const selectedId = el("entryFacultyId").value;
        const existingFaculty = selectedId
          ? state.people.some((person) => person.id === selectedId)
          : state.people.some((person) => person.name.toLowerCase() === enteredName);
        const addingFaculty = Boolean(enteredName) && !existingFaculty && customFacultyConfirmed;
        el("newFacultyFields").hidden = !addingFaculty;
        el("newFacultyId").required = false;
        el("newFacultyDepartment").required = addingFaculty;
        if (!addingFaculty) el("newFacultyId").value = "";
      }

      function renderEntryFacultySuggestions() {
        const query = el("entryFaculty").value.trim().toLowerCase();
        const matches = state.people.filter((person) =>
          person.name.toLowerCase().includes(query) ||
          person.department.toLowerCase().includes(query) ||
          person.id.toLowerCase().includes(query)
        );
        const exactMatch = state.people.some((person) => person.name.toLowerCase() === query);
        const suggestions = matches.map((person) =>
          `<button class="faculty-suggestion" type="button" data-entry-person="${esc(person.id)}"><span>${esc(person.name)}</span><span class="tag">${esc(person.department)} · ${esc(person.id)}</span></button>`
        );
        if (query && !exactMatch) {
          suggestions.push(`<div class="faculty-add-prompt"><p>“${esc(el("entryFaculty").value.trim())}” is not in the faculty list. Would you like to add this name?</p><button class="button primary small" type="button" data-entry-new>Add this name</button></div>`);
        }
        el("entryFacultyOptions").innerHTML = suggestions.length
          ? suggestions.join("")
          : `<div class="faculty-suggestion-empty">No matching faculty found.</div>`;
        el("entryFacultyOptions").hidden = false;
        el("entryFacultyPicker").classList.add("open");
        el("entryFaculty").setAttribute("aria-expanded", "true");
      }

      function hideEntryFacultySuggestions() {
        el("entryFacultyOptions").hidden = true;
        el("entryFacultyPicker").classList.remove("open");
        el("entryFaculty").setAttribute("aria-expanded", "false");
      }

      function addTimetableEntry(event) {
        event.preventDefault();
        try {
          let person;
          let isNewFaculty = false;
          const enteredName = el("entryFaculty").value.trim();
          const selectedId = el("entryFacultyId").value;
          const existingFaculty = selectedId
            ? state.people.find((item) => item.id === selectedId)
            : state.people.find((item) => item.name.toLowerCase() === enteredName.toLowerCase());
          if (selectedId && !existingFaculty) throw new Error("That faculty member is no longer available. Please select again.");
          if (existingFaculty) {
            person = existingFaculty;
          } else {
            if (!customFacultyConfirmed) throw new Error("That name is not in the faculty list. Choose “Add this name” before continuing.");
            const enteredId = el("newFacultyId").value.trim();
            const name = enteredName;
            const department = el("newFacultyDepartment").value;
            if (!name || !department) throw new Error("Enter the new faculty name and department.");
            const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "faculty";
            const baseId = enteredId || `manual-${slug}`;
            let id = baseId;
            let suffix = 2;
            while (state.people.some((item) => item.id.toLowerCase() === id.toLowerCase())) {
              if (enteredId) throw new Error("That faculty ID is already in the timetable. Select the existing faculty instead.");
              id = `${baseId}-${suffix++}`;
            }
            person = { id, name, department, portalMatched: /^\d+$/.test(id), scheduledSlots: 0, distinctClasses: 0 };
            isNewFaculty = true;
          }

          const day = el("entryDay").value;
          const start = el("entryStart").value;
          const end = el("entryEnd").value;
          if (!days.includes(day)) throw new Error("Select a valid timetable day.");
          if (!start || !end || toMinutes(start) >= toMinutes(end)) {
            throw new Error("End time must be after start time.");
          }
          const row = {
            id: person.id,
            name: person.name,
            department: person.department,
            day,
            start,
            end,
            courseCode: el("entryCourseCode").value.trim(),
            course: el("entryCourse").value.trim(),
            classId: el("entryClassId").value.trim(),
            room: el("entryRoom").value.trim(),
            manuallyAdded: true
          };
          if (!row.course || !row.room) throw new Error("Enter a course title and room.");

          if (isNewFaculty) {
            state.people.push(person);
            state.people.sort((a, b) => a.name.localeCompare(b.name));
          }
          state.rows.push(row);
          person.scheduledSlots = (person.scheduledSlots || 0) + 1;
          person.distinctClasses = new Set(state.rows.filter((item) => item.id === person.id).map((item) => item.classId).filter(Boolean)).size;
          state.manualEntryCount += 1;
          state.view = "faculty";
          state.layout = "cards";
          state.query = "";
          state.selected = new Set([person.id]);
          state.selectedDays = new Set([day]);
          state.period = "all";
          state.freeOnly = false;
          el("searchInput").value = "";
          el("entryDialog").classList.remove("open");
          render();
          const saved = saveTimetableSnapshot();
          toast(saved
            ? `Entry added to ${person.name}'s timetable and saved in this browser.`
            : "Entry added for this session. Export Excel to keep the change.");
        } catch (error) {
          console.error("Could not add timetable entry", error);
          toast(error.message || "Could not add this timetable entry.");
        }
      }

      el("dayButtons").addEventListener("click", (event) => {
        const button = event.target.closest("[data-day]");
        if (!button) return;
        const day = button.dataset.day;
        state.substituteQuickPicksClosed = false;
        if (state.layout === "substitute") {
          state.selectedDays = new Set([day]);
        } else {
          state.selectedDays.has(day) ? state.selectedDays.delete(day) : state.selectedDays.add(day);
          if (!state.selectedDays.size) state.selectedDays.add(day);
        }
        render();
      });
      document.querySelectorAll("[data-day-set]").forEach((button) => button.addEventListener("click", () => {
        const set = button.dataset.daySet;
        state.substituteQuickPicksClosed = false;
        if (set === "weekdays") state.selectedDays = new Set(days.slice(0, 5));
        else if (set === "week") state.selectedDays = new Set(days);
        else state.selectedDays = new Set([days[(new Date().getDay() + 6) % 7] || "Mon"]);
        render();
      }));
      el("periodButtons").addEventListener("click", (event) => {
        const button = event.target.closest("[data-period]");
        if (!button) return;
        state.period = button.dataset.period;
        render();
      });
      [el("customStart"), el("customEnd")].forEach((input) => input.addEventListener("change", () => {
        state.customStart = el("customStart").value;
        state.customEnd = el("customEnd").value;
        if (toMinutes(state.customStart) >= toMinutes(state.customEnd)) {
          toast("End time must be after start time.");
          state.customEnd = "17:00";
          el("customEnd").value = state.customEnd;
        }
        render();
      }));
      el("peopleList").addEventListener("change", (event) => {
        const input = event.target.closest("[data-person]");
        if (!input) return;
        el("groupSelect").value = "";
        state.substituteQuickPicksClosed = false;
        if (state.layout === "substitute" && state.view === "faculty") {
          if (input.checked) {
            state.selected = new Set([input.dataset.person]);
            state.substituteAbsenceId = input.dataset.person;
            state.substituteFormCleared = false;
            el("peopleList").querySelectorAll("[data-person]").forEach((checkbox) => {
              checkbox.checked = checkbox.dataset.person === input.dataset.person;
            });
          } else {
            state.selected.clear();
            state.substituteAbsenceId = "";
            el("peopleList").querySelectorAll("[data-person]").forEach((checkbox) => {
              checkbox.checked = false;
            });
          }
          state.substituteStart = "";
          state.substituteEnd = "";
          state.substituteDate = "";
          state.substituteResults = [];
          state.substituteMultiDayResults = [];
          state.collapsedSubstituteResults.clear();
        } else {
          input.checked ? state.selected.add(input.dataset.person) : state.selected.delete(input.dataset.person);
        }
        state.groupTableFacultyIds = new Set(state.selected);
        renderResults();
        el("selectionCount").textContent = `${state.selected.size} selected`;
        renderSelectedFaculty();
        pulseSaveGroupButton();
      });
      el("cards").addEventListener("click", (event) => {
        const closeButton = event.target.closest("[data-close-substitute-quick-picks]");
        if (closeButton) {
          state.substituteQuickPicksClosed = true;
          renderResults();
          return;
        }

        const openButton = event.target.closest("[data-open-substitute-quick-picks]");
        if (openButton) {
          state.substituteQuickPicksClosed = false;
          renderResults();
          return;
        }

        const restoreButton = event.target.closest("[data-substitute-show-again]");
        if (restoreButton) {
          const selectedPeople = state.people.filter((person) => state.selected.has(person.id));
          if (selectedPeople.length === 1 && state.selectedDays.size === 1) {
            const prefix = `${JSON.stringify([selectedPeople[0].id, [...state.selectedDays][0]]).slice(0, -1)},`;
            for (const key of state.dismissedSubstituteQuickPicks) {
              if (key.startsWith(prefix)) state.dismissedSubstituteQuickPicks.delete(key);
            }
            renderResults();
          }
          return;
        }

        const removeButton = event.target.closest("[data-substitute-quick-remove]");
        if (removeButton) {
          state.dismissedSubstituteQuickPicks.add(removeButton.dataset.substituteQuickRemove);
          renderResults();
          window.requestAnimationFrame(() => {
            const showAgainButton = el("cards").querySelector("[data-substitute-show-again-all]");
            if (!showAgainButton) return;
            showAgainButton.classList.remove("needs-attention");
            void showAgainButton.offsetWidth;
            showAgainButton.classList.add("needs-attention");
            window.setTimeout(() => showAgainButton.classList.remove("needs-attention"), 2600);
          });
          return;
        }

        const entryButton = event.target.closest("[data-substitute-quick-pick]");
        if (!entryButton) return;
        state.substituteAvailabilityMode = "class";
        state.substituteActiveCourseKey = entryButton.dataset.substituteQuickPick;
        const row = state.rows.find((item) =>
          substituteQuickPickKey(item) === entryButton.dataset.substituteQuickPick
        );
        const person = row && state.people.find((item) => item.id === row.id);
        if (!row || !person) {
          toast("That class entry is no longer available.");
          renderResults();
          return;
        }
        state.substituteActiveClassesDay = row.day;
        state.substituteClassesClosed.delete(row.day);
        const requestId = entryButton.dataset.substituteRequestId;
        if (requestId) {
          const request = state.substituteRequests.find((item) => item.id === requestId);
          if (request) {
            request.start = row.start;
            request.end = row.end;
            state.substituteQuickPicksClosed = false;
            renderResults();
            return;
          }
        }

        state.substituteAbsenceId = person.id;
        state.substituteDay = row.day;
        state.substituteDate = dateForWeekday(row.day);
        state.substituteStart = row.start;
        state.substituteEnd = row.end;
        state.substituteScope = "all";
        state.substituteFormCleared = false;
        state.substituteResults = [];
        renderResults();
      });
      el("searchInput").addEventListener("input", () => {
        state.query = el("searchInput").value.trim();
        renderPeople();
        renderResults();
      });
      el("freeOnly").addEventListener("change", () => {
        state.freeOnly = el("freeOnly").checked;
        renderResults();
      });
      el("cards").addEventListener("change", (event) => {
        const substituteControl = event.target.id;
        if (["substituteDayView", "substituteScopeView"].includes(substituteControl)) {
          if (substituteControl === "substituteDayView") {
            state.substituteDay = event.target.value;
            state.substituteDate = nearestSubstituteDate(state.substituteDay);
            state.substituteStart = "";
            state.substituteEnd = "";
            state.substituteMultiDayResults = [];
            state.collapsedSubstituteResults.delete("primary");
            invalidateSubstituteBulkRequest("primary", true);
            el("cards").querySelector('[data-substitute-result-key="primary"]')?.remove();
          } else {
            state.substituteScope = event.target.value;
            state.substituteMultiDayResults = completeSubstituteAvailabilityResults();
            invalidateSubstituteBulkRequest("primary");
          }
          state.substituteQuickPicksClosed = false;
          renderResults();
          return;
        }
        const requestField = event.target.dataset.substituteRequestField;
        if (requestField) {
          const row = event.target.closest("[data-substitute-request-id]");
          const request = state.substituteRequests.find((item) => item.id === row?.dataset.substituteRequestId);
          if (request) {
            if (requestField === "faculty") {
              request.facultyId = event.target.value;
              request.start = "";
              request.end = "";
              invalidateSubstituteBulkRequest(request.id, true);
            } else if (requestField === "day") {
              request.day = event.target.value;
              request.date = nearestSubstituteDate(request.day);
              request.start = "";
              request.end = "";
              state.substituteMultiDayResults = [];
              state.collapsedSubstituteResults.delete(request.id);
              invalidateSubstituteBulkRequest(request.id, true);
            } else if (requestField === "scope") {
              request.scope = event.target.value;
              state.substituteMultiDayResults = completeSubstituteAvailabilityResults();
              invalidateSubstituteBulkRequest(request.id);
            }
            renderResults();
          }
          return;
        }
        const input = event.target.closest("[data-group-table-faculty]");
        if (!input) return;
        input.checked
          ? state.groupTableFacultyIds.add(input.dataset.groupTableFaculty)
          : state.groupTableFacultyIds.delete(input.dataset.groupTableFaculty);
        renderResults();
      });
      el("cards").addEventListener("click", (event) => {
        const manualPick = event.target.closest("[data-substitute-bulk-manual-pick]");
        if (manualPick) {
          assignSubstituteManually(
            manualPick.dataset.substituteBulkManualPick,
            manualPick.dataset.substituteBulkClassKey,
            manualPick.dataset.substituteBulkSubstituteId
          );
          return;
        }
        const assignSlotButton = event.target.closest("[data-substitute-assign-slot]");
        if (assignSlotButton) {
          openSubstituteCoverageRequest(
            assignSlotButton.dataset.substituteAssignSlot,
            assignSlotButton.dataset.substituteAssignSlotClassKey,
            assignSlotButton.dataset.substituteAssignSlotSubstituteId
          );
          return;
        }
        const selectButton = event.target.closest("[data-group-table-select]");
        if (selectButton) {
          state.groupTableFacultyIds = selectButton.dataset.groupTableSelect === "all"
            ? new Set(state.selected)
            : new Set();
          renderResults();
          return;
        }
        const action = event.target.closest("[data-group-table-action]");
        if (action && action.dataset.groupTableAction === "save-pdf") {
          const entities = state.view === "faculty" ? state.people : roomOptions();
          const visibleEntities = entities.filter((person) =>
            state.selected.has(person.id) && state.groupTableFacultyIds.has(person.id)
          );
          const { start, end } = range();
          saveCommonFreePdf(visibleEntities, start, end);
        }
      });
      el("everyoneButton").addEventListener("click", () => {
        state.departmentFilter = "all";
        renderPeople();
      });
      el("csButton").addEventListener("click", () => {
        state.departmentFilter = "CS";
        renderPeople();
      });
      el("seButton").addEventListener("click", () => {
        state.departmentFilter = "SE";
        renderPeople();
      });
      el("clearButton").addEventListener("click", () => setSelected([]));
      el("groupSelect").addEventListener("change", () => {
        if (!el("groupSelect").value) return;
        try {
          const groups = readSavedGroups();
          const group = groups[Number(el("groupSelect").value)];
          if (group) setSelected(group.ids.filter((id) => state.people.some((person) => person.id === id)), true);
        } catch (error) {
          console.error("Could not load saved group", error);
          toast(error.message || "Could not load that group.");
        }
      });
      el("savedGroupPickerButton").addEventListener("click", () => {
        const isOpen = el("savedGroupPicker").classList.toggle("open");
        el("savedGroupPickerButton").setAttribute("aria-expanded", String(isOpen));
      });
      el("savedGroupPickerMenu").addEventListener("click", (event) => {
        const moveButton = event.target.closest("[data-saved-group-index]");
        if (moveButton) {
          event.stopPropagation();
          try {
            moveSavedGroup(Number(moveButton.dataset.savedGroupIndex), moveButton.dataset.savedGroupDirection);
          } catch (error) {
            console.error("Could not reorder saved groups", error);
            toast(error.message || "Could not reorder saved groups.");
          }
          return;
        }
        const groupButton = event.target.closest("[data-load-saved-group]");
        if (!groupButton) return;
        el("groupSelect").value = groupButton.dataset.loadSavedGroup;
        closeSavedGroupPicker();
        el("groupSelect").dispatchEvent(new Event("change", { bubbles: true }));
      });
      document.addEventListener("click", (event) => {
        if (!el("savedGroupPicker").contains(event.target)) closeSavedGroupPicker();
        if (!event.target.closest("#substituteAbsentFacultyPicker")) hideSubstituteFacultySuggestions();
        if (!event.target.closest("[data-substitute-request-faculty-picker]")) {
          document.querySelectorAll("[data-substitute-request-faculty-picker]").forEach((picker) => {
            const suggestions = picker.querySelector(".faculty-suggestions");
            if (suggestions) suggestions.hidden = true;
            picker.classList.remove("open");
            picker.querySelector("input")?.setAttribute("aria-expanded", "false");
          });
        }
        if (!event.target.closest("[data-substitute-custom]")) {
          document.querySelectorAll("[data-substitute-custom-menu]").forEach((menu) => {
            menu.hidden = true;
            menu.closest("[data-substitute-custom]").querySelector("[data-substitute-custom-trigger]").setAttribute("aria-expanded", "false");
          });
        }
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !el("savedGroupPicker").classList.contains("open")) return;
        closeSavedGroupPicker();
        el("savedGroupPickerButton").focus();
      });
      el("cards").addEventListener("keydown", (event) => {
        if (event.target.matches("[data-substitute-active-day]") && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          event.target.click();
        }
      });
      el("cards").addEventListener("toggle", (event) => {
        const dropdown = event.target.closest("[data-substitute-result-key]");
        if (!dropdown) return;
        const key = dropdown.dataset.substituteResultKey;
        dropdown.open
          ? state.collapsedSubstituteResults.delete(key)
          : state.collapsedSubstituteResults.add(key);
      }, true);
      el("cards").addEventListener("submit", (event) => {
        if (event.target.id !== "substituteOverviewForm") return;
        event.preventDefault();
        let absentId = el("substituteAbsentFacultyId").value;
        if (!absentId) {
          const typed = normalizedName(el("substituteAbsentFaculty").value);
          const exact = state.people.find((person) =>
            normalizedName(person.name) === typed ||
            normalizedName(person.id) === typed
          );
          if (exact) absentId = exact.id;
        }
        if (!absentId && state.substituteSearchMode === "custom" && state.substituteRequests.length) {
          absentId = state.substituteRequests.find((request) => request.facultyId)?.facultyId || "";
        }
        if (!absentId) {
          toast("Search and select one absent faculty member.");
          return;
        }
        state.substituteAbsenceId = absentId;
        if (state.substituteSearchMode === "custom") {
          state.substituteDay = el("substituteDayView").value;
          state.substituteDate = nearestSubstituteDate(state.substituteDay);
          state.substituteScope = el("substituteScopeView").value;
        } else {
          if (!state.substituteDate) state.substituteDate = nearestSubstituteDate(state.substituteDay || "Mon");
          if (!state.substituteDay) state.substituteDay = meetingDay(state.substituteDate);
          if (!state.substituteStart) state.substituteStart = "13:20";
          if (!state.substituteEnd) state.substituteEnd = "14:10";
          if (!state.substituteScope) state.substituteScope = "all";
        }
        state.substituteFormCleared = false;
        state.substituteQuickPicksClosed = false;
        if (!state.substituteDate || !state.substituteDay) {
          toast("Select a day before searching.");
          return;
        }
        if (!state.substituteStart || !state.substituteEnd) {
          toast("Select a class from the timetable to set its time.");
          return;
        }
        if (toMinutes(state.substituteEnd) <= toMinutes(state.substituteStart)) {
          toast("End time must be later than start time.");
          return;
        }
        if (state.substituteSearchMode === "custom") {
          for (const request of state.substituteRequests) {
            if (!request.facultyId) {
              toast("Select absent faculty for every added request.");
              return;
            }
            if (!request.day || !request.date || !request.start || !request.end) {
              toast("Select a day and timetable class for every added faculty.");
              return;
            }
            if (toMinutes(request.end) <= toMinutes(request.start)) {
              toast("Each added day's end time must be later than its start time.");
              return;
            }
          }
          state.substituteMultiDayResults = completeSubstituteAvailabilityResults();
          state.collapsedSubstituteResults.clear();
        }
        renderResults();
      });
      el("cards").addEventListener("input", (event) => {
        if (event.target.id === "substituteAbsentFaculty") {
          el("substituteAbsentFacultyId").value = "";
          state.substituteAbsenceId = "";
          invalidateSubstituteBulkRequest("primary", true);
          state.substituteFormCleared = true;
          state.substituteQuickPicksClosed = false;
          state.substituteMultiDayResults = [];
          state.collapsedSubstituteResults.delete("primary");
          renderSubstituteFacultySuggestions(event.target.value);
          return;
        }
        const requestInput = event.target.closest("[data-substitute-request-faculty-search]");
        if (!requestInput) return;
        const request = state.substituteRequests.find((item) =>
          item.id === requestInput.dataset.substituteRequestFacultySearch
        );
        if (!request) return;
        request.facultyId = "";
        request.facultyQuery = requestInput.value;
        invalidateSubstituteBulkRequest(request.id, true);
        state.substituteMultiDayResults = [];
        state.collapsedSubstituteResults.delete(request.id);
        requestInput.closest(".substitute-request-row")?.querySelector("[data-substitute-result-key]")?.remove();
        renderRequestFacultySuggestions(request.id, requestInput.value);
      });
      el("cards").addEventListener("focusin", (event) => {
        if (event.target.id === "substituteAbsentFaculty") {
          renderSubstituteFacultySuggestions(event.target.value);
          return;
        }
        const requestInput = event.target.closest("[data-substitute-request-faculty-search]");
        if (requestInput) renderRequestFacultySuggestions(
          requestInput.dataset.substituteRequestFacultySearch,
          requestInput.value
        );
      });
      el("cards").addEventListener("click", (event) => {
        const searchModeButton = event.target.closest("[data-substitute-search-mode]");
        if (searchModeButton) {
          state.substituteSearchMode = searchModeButton.dataset.substituteSearchMode;
          renderResults();
          return;
        }
        const showAgainAll = event.target.closest("[data-substitute-show-again-all]");
        if (showAgainAll) {
          event.preventDefault();
          event.stopPropagation();
          state.dismissedSubstituteQuickPicks.clear();
          state.substituteClassesCleared = false;
          state.substituteClassesHidden = false;
          renderResults();
          return;
        }
        const clearClasses = event.target.closest("[data-substitute-clear-classes]");
        if (clearClasses) {
          event.preventDefault();
          event.stopPropagation();
          state.substituteClassesHidden = true;
          state.substituteClassesClosed.clear();
          state.substituteClassesClosed.add(state.substituteActiveClassesDay);
          renderResults();
          return;
        }
        if (event.target.closest("#substituteShowCourses")) {
          event.preventDefault();
          state.substituteClassesHidden = false;
          state.substituteClassesCleared = false;
          state.substituteClassesClosed.clear();
          state.substituteActiveClassesDay = state.substituteDay;
          renderResults();
          return;
        }
        const activeDayChip = event.target.closest("[data-substitute-active-day]");
        if (activeDayChip) {
          event.preventDefault();
          event.stopPropagation();
          const day = activeDayChip.dataset.substituteActiveDay;
          const wasActive = state.substituteActiveClassesDay === day;
          const wasOpen = wasActive && !state.substituteClassesClosed.has(day);
          if (state.substituteAvailabilityMode === "whole-week" || state.substituteAvailabilityMode === "whole-day") {
            state.substituteAvailabilityMode = "class";
            state.substituteActiveClassesDay = day;
            state.substituteActiveCourseKey = "";
            state.substituteClassesClosed.clear();
            renderResults();
            return;
          }
          if (!wasActive) {
            if (state.substituteAvailabilityMode !== "whole-week") state.substituteAvailabilityMode = "class";
            state.substituteActiveCourseKey = "";
          }
          state.substituteActiveClassesDay = day;
          state.substituteClassesClosed.clear();
          if (wasActive && wasOpen) state.substituteClassesClosed.add(day);
          renderResults();
          return;
        }
        const availabilityModeButton = event.target.closest("[data-substitute-availability-mode]");
        if (availabilityModeButton) {
          state.substituteAvailabilityMode = availabilityModeButton.dataset.substituteAvailabilityMode;
          if (state.substituteAvailabilityMode === "whole-day") {
            const today = localDateValue(new Date());
            state.substituteActiveClassesDay = meetingDay(today);
            state.substituteActiveCourseKey = "";
            state.substituteClassesClosed.clear();
          } else if (state.substituteAvailabilityMode === "whole-week") {
            state.substituteClassesClosed.clear();
          }
          renderResults();
          return;
        }
        const classesSummary = event.target.closest(".substitute-classes-dropdown > summary");
        if (classesSummary) {
          if (event.target.closest("[data-substitute-active-day]")) return;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const customTrigger = event.target.closest("[data-substitute-custom-trigger]");
        if (customTrigger) {
          const id = customTrigger.dataset.substituteCustomTrigger;
          const wrapper = customTrigger.closest("[data-substitute-custom]");
          const menu = wrapper.querySelector("[data-substitute-custom-menu]");
          const willOpen = menu.hidden;
          document.querySelectorAll("[data-substitute-custom-menu]").forEach((item) => {
            item.hidden = true;
            item.closest("[data-substitute-custom]").querySelector("[data-substitute-custom-trigger]").setAttribute("aria-expanded", "false");
          });
          menu.hidden = !willOpen;
          customTrigger.setAttribute("aria-expanded", String(willOpen));
          if (willOpen) menu.querySelector(".substitute-custom-option.selected")?.scrollIntoView({ block: "nearest" });
          return;
        }
        const customOption = event.target.closest("[data-substitute-custom-option]");
        if (customOption) {
          const id = customOption.dataset.substituteCustomOption;
          const select = el(id);
          if (!select) return;
          select.value = customOption.dataset.value;
          const wrapper = customOption.closest("[data-substitute-custom]");
          wrapper.querySelector("[data-substitute-custom-label]").textContent = customOption.querySelector("span").textContent;
          wrapper.querySelector("[data-substitute-custom-menu]").hidden = true;
          wrapper.querySelector("[data-substitute-custom-trigger]").setAttribute("aria-expanded", "false");
          for (const option of select.options) option.selected = option.value === customOption.dataset.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          return;
        }
        const requestFacultyClear = event.target.closest("[data-substitute-request-faculty-clear]");
        if (requestFacultyClear) {
          const requestId = requestFacultyClear.dataset.substituteRequestFacultyClear;
          const request = state.substituteRequests.find((item) => item.id === requestId);
          if (!request) return;
          request.facultyId = "";
          request.facultyQuery = "";
          request.start = "";
          request.end = "";
          invalidateSubstituteBulkRequest(requestId, true);
          state.collapsedSubstituteResults.delete(requestId);
          state.substituteMultiDayResults = [];
          renderResults();
          const input = document.querySelector(`[data-substitute-request-faculty-search="${requestId}"]`);
          input?.focus();
          renderRequestFacultySuggestions(requestId, "");
          return;
        }
        const requestFacultyOption = event.target.closest("[data-substitute-request-faculty-id]");
        if (requestFacultyOption) {
          event.preventDefault();
          const requestId = requestFacultyOption.dataset.substituteRequestId;
          const request = state.substituteRequests.find((item) => item.id === requestId);
          const person = state.people.find((item) => item.id === requestFacultyOption.dataset.substituteRequestFacultyId);
          if (!request || !person) return;
          request.facultyId = person.id;
          request.facultyQuery = person.name;
          request.start = "";
          request.end = "";
          request.scope = "all";
          invalidateSubstituteBulkRequest(requestId, true);
          state.substituteMultiDayResults = [];
          state.collapsedSubstituteResults.delete(requestId);
          renderResults();
          return;
        }
        const primaryClassButton = event.target.closest("[data-substitute-primary-start][data-substitute-primary-end]");
        if (primaryClassButton) {
          state.substituteDate = nearestSubstituteDate(state.substituteDay);
          state.substituteStart = primaryClassButton.dataset.substitutePrimaryStart;
          state.substituteEnd = primaryClassButton.dataset.substitutePrimaryEnd;
          invalidateSubstituteBulkRequest("primary", true);
          state.collapsedSubstituteResults.delete("primary");
          state.substituteMultiDayResults = completeSubstituteAvailabilityResults();
          renderResults();
          return;
        }
        const requestClassButton = event.target.closest("[data-substitute-request-start][data-substitute-request-end]");
        if (requestClassButton) {
          const request = state.substituteRequests.find((item) => item.id === requestClassButton.dataset.substituteRequestId);
          if (request) {
            request.date = nearestSubstituteDate(request.day);
            request.start = requestClassButton.dataset.substituteRequestStart;
            request.end = requestClassButton.dataset.substituteRequestEnd;
            invalidateSubstituteBulkRequest(request.id, true);
            state.collapsedSubstituteResults.delete(request.id);
            state.substituteMultiDayResults = completeSubstituteAvailabilityResults();
            renderResults();
          }
          return;
        }
        const addDayButton = event.target.closest("#substituteAddDay");
        if (addDayButton) {
          state.substituteClassesCleared = false;
          state.substituteClassesHidden = false;
          state.substituteClassesClosed.clear();
          state.substituteRequestCounter += 1;
          state.substituteRequests.push({
            id: `substitute-request-${state.substituteRequestCounter}`,
            facultyId: "",
            facultyQuery: "",
            day: "",
            date: "",
            start: "",
            end: "",
            scope: "all"
          });
          renderResults();
          return;
        }
        const removeRequestButton = event.target.closest("[data-remove-substitute-request]");
        if (removeRequestButton) {
          const requestId = removeRequestButton.dataset.removeSubstituteRequest;
          invalidateSubstituteBulkRequest(requestId, true);
          state.substituteRequests = state.substituteRequests.filter((request) => request.id !== requestId);
          state.collapsedSubstituteResults.delete(requestId);
          state.substituteMultiDayResults = [];
          renderResults();
          return;
        }
        const clearRequestButton = event.target.closest("[data-clear-substitute-request]");
        if (clearRequestButton) {
          const request = state.substituteRequests.find((item) => item.id === clearRequestButton.dataset.clearSubstituteRequest);
          if (request) {
            request.facultyId = "";
            request.facultyQuery = "";
            request.day = "";
            request.date = "";
            request.start = "";
            request.end = "";
            request.scope = "all";
            invalidateSubstituteBulkRequest(request.id, true);
            state.substituteMultiDayResults = [];
            state.collapsedSubstituteResults.delete(request.id);
            renderResults();
          }
          return;
        }
        const pdfButton = event.target.closest("[data-substitute-save-pdf]");
        if (pdfButton) {
          const absent = state.people.find((person) => person.id === state.substituteAbsenceId);
          if (!absent) {
            toast("Select an absent faculty member before saving this report.");
            return;
          }
          const activeDay = state.substituteActiveClassesDay || state.substituteDay;
          const activeRequest = state.substituteRequests.find((request) =>
            request.date && meetingDay(request.date) === activeDay
          );
          const wholeDay = state.substituteAvailabilityMode === "whole-day";
          const wholeWeek = state.substituteAvailabilityMode === "whole-week";
          const classRows = wholeWeek
            ? combineDuplicateScheduleRows(state.rows
              .filter((row) => row.id === state.substituteAbsenceId)
              .sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day) || a.start.localeCompare(b.start) || a.end.localeCompare(b.end)))
            : wholeDay
              ? combineDuplicateScheduleRows(state.rows
                .filter((row) => row.id === state.substituteAbsenceId && row.day === activeDay)
                .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)))
              : [];
          const pdfStart = activeRequest?.start || (activeDay === state.substituteDay ? state.substituteStart : "");
          const pdfEnd = activeRequest?.end || (activeDay === state.substituteDay ? state.substituteEnd : "");
          const courses = wholeDay || wholeWeek
            ? coursesForSubstituteClasses(classRows)
            : absentCoursesForSlot(state.substituteAbsenceId, activeDay, pdfStart, pdfEnd);
          const available = wholeDay || wholeWeek
            ? availableSubstitutesForClasses(state.substituteAbsenceId, classRows, state.substituteScope)
            : availableSubstitutes(state.substituteAbsenceId, activeDay, pdfStart, pdfEnd, state.substituteScope);
          const orderedAvailable = courses.length
            ? [...available].sort((a, b) =>
              Number(teachesAnyCourse(b.id, courses)) - Number(teachesAnyCourse(a.id, courses))
            )
            : available;
          const reportDateValue = activeRequest?.date || (
            state.substituteDate && meetingDay(state.substituteDate) === activeDay
              ? state.substituteDate
              : dateForWeekday(activeDay)
          );
          saveSubstituteAvailabilityPdf(
            absent,
            orderedAvailable,
            courses,
            wholeDay,
            classRows,
            wholeWeek ? "Full week" : activeDay,
            wholeWeek ? "" : reportDateValue,
            wholeWeek
          );
          return;
        }

        const facultyCard = event.target.closest("[data-substitute-detail-id]");
        if (facultyCard) {
          openSubstituteFacultyDetails(facultyCard.dataset.substituteDetailId);
          return;
        }
        if (event.target.closest("#clearSubstituteFields")) {
          const keepAddedRequests = state.substituteSearchMode === "custom";
          invalidateSubstituteBulkRequest("primary", true);
          state.substituteAbsenceId = "";
          state.substituteDay = "";
          state.substituteDate = "";
          state.substituteStart = "";
          state.substituteEnd = "";
          state.substituteFormCleared = true;
          state.substituteResults = [];
          if (keepAddedRequests) {
            if (!state.substituteRequests.length) state.substituteScope = "all";
            state.substituteMultiDayResults = state.substituteMultiDayResults.filter((result) =>
              result.requestId !== "primary"
            );
            state.collapsedSubstituteResults.delete("primary");
          } else {
            state.substituteScope = "all";
            state.substituteRequests.forEach((request) => {
              request.facultyId = "";
              request.facultyQuery = "";
              request.day = "";
              request.date = "";
              request.start = "";
              request.end = "";
              invalidateSubstituteBulkRequest(request.id, true);
            });
            state.substituteMultiDayResults = [];
            state.collapsedSubstituteResults.clear();
          }
          renderResults();
          el("substituteAbsentFaculty").focus();
          return;
        }
        if (event.target.closest("#substituteAbsentFacultyClear")) {
          event.preventDefault();
          invalidateSubstituteBulkRequest("primary", true);
          state.substituteAbsenceId = "";
          state.substituteDay = "";
          state.substituteDate = "";
          state.substituteStart = "";
          state.substituteEnd = "";
          state.substituteMultiDayResults = state.substituteSearchMode === "custom"
            ? state.substituteMultiDayResults.filter((result) => result.requestId !== "primary")
            : [];
          state.collapsedSubstituteResults.delete("primary");
          state.substituteFormCleared = true;
          renderResults();
          el("substituteAbsentFaculty").focus();
          renderSubstituteFacultySuggestions("");
          return;
        }
        const absentOption = event.target.closest("[data-substitute-absent-id]");
        if (absentOption) {
          event.preventDefault();
          const person = state.people.find((item) => item.id === absentOption.dataset.substituteAbsentId);
          if (!person) return;
          el("substituteAbsentFaculty").value = person.name;
          el("substituteAbsentFacultyId").value = person.id;
          state.substituteAbsenceId = person.id;
          state.substituteAvailabilityMode = "class";
          invalidateSubstituteBulkRequest("primary", true);
          state.substituteDay = "";
          state.substituteDate = "";
          state.substituteStart = "";
          state.substituteEnd = "";
          state.substituteFormCleared = false;
          state.substituteQuickPicksClosed = false;
          state.substituteMultiDayResults = [];
          state.collapsedSubstituteResults.delete("primary");
          if (state.substituteSearchMode === "simple") {
            state.substituteClassesHidden = false;
            state.substituteClassesCleared = false;
          }
          hideSubstituteFacultySuggestions();
          renderResults();
          return;
        }
      });
      el("closeSubstituteDetails").addEventListener("click", () => el("substituteDetailsDialog").classList.remove("open"));
      el("substituteDetailsDialog").addEventListener("click", (event) => {
        if (event.target === el("substituteDetailsDialog")) el("substituteDetailsDialog").classList.remove("open");
      });
      el("closeSubstituteCoverageDialog").addEventListener("click", () => el("substituteCoverageDialog").classList.remove("open"));
      el("substituteCoverageDialog").addEventListener("click", (event) => {
        if (event.target === el("substituteCoverageDialog")) el("substituteCoverageDialog").classList.remove("open");
      });
      el("copySubstituteCoverageMessage").addEventListener("click", async () => {
        const message = [
          "Class Coverage Request",
          el("substituteCoverageMessage").textContent
        ].join("\n");
        try {
          await navigator.clipboard.writeText(message);
          toast("Coverage request copied.");
        } catch (error) {
          console.error("Could not copy the coverage request.", error);
          window.prompt("Copy this message:", message);
        }
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && el("substituteDetailsDialog").classList.contains("open")) {
          el("substituteDetailsDialog").classList.remove("open");
        }
        if (event.key === "Escape" && el("substituteCoverageDialog").classList.contains("open")) {
          el("substituteCoverageDialog").classList.remove("open");
        }
      });
      el("saveGroupButton").addEventListener("click", () => {
        if (!state.selected.size) { toast("Select at least one faculty member first."); return; }
        openGroupEditor("create");
      });
      el("saveGroupButton").addEventListener("animationend", (event) => {
        if (event.animationName === "save-group-pulse") {
          el("saveGroupButton").classList.remove("save-group-pulse");
        }
      });
      el("manageGroupsButton").addEventListener("click", () => openGroupEditor("edit", 0));
      el("courseTransferButton").addEventListener("click", openCourseTransferDialog);
      el("cancelCourseTransfer").addEventListener("click", () => el("courseTransferDialog").classList.remove("open"));
      el("courseTransferDialog").addEventListener("click", (event) => {
        const facultyOption = event.target.closest("[data-course-transfer-faculty-id]");
        if (facultyOption) {
          event.preventDefault();
          selectCourseTransferFaculty(facultyOption.dataset.courseTransferFacultyId);
          return;
        }
        if (!event.target.closest("#courseTransferFacultyPicker")) hideCourseTransferFacultySuggestions();
        if (event.target === el("courseTransferDialog")) el("courseTransferDialog").classList.remove("open");
      });
      el("courseTransferFacultySearch").addEventListener("input", (event) => {
        courseTransferFacultyId = "";
        el("courseTransferFaculty").value = "";
        courseTransferAssignments.clear();
        el("courseTransferError").hidden = true;
        renderCourseTransferCourses();
        renderCourseTransferFacultySuggestions(event.target.value);
      });
      el("courseTransferFacultySearch").addEventListener("focus", (event) => {
        renderCourseTransferFacultySuggestions(event.target.value);
      });
      el("courseTransferFacultySearch").addEventListener("keydown", (event) => {
        const suggestions = el("courseTransferFacultySuggestions");
        const firstOption = suggestions.querySelector("[data-course-transfer-faculty-id]");
        if (event.key === "ArrowDown" && firstOption) {
          event.preventDefault();
          firstOption.focus();
        } else if (event.key === "Enter" && !courseTransferFacultyId && firstOption) {
          event.preventDefault();
          firstOption.click();
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          hideCourseTransferFacultySuggestions();
        }
      });
      el("courseTransferFacultySuggestions").addEventListener("keydown", (event) => {
        const options = [...el("courseTransferFacultySuggestions").querySelectorAll("[data-course-transfer-faculty-id]")];
        const currentIndex = options.indexOf(event.target.closest("[data-course-transfer-faculty-id]"));
        if (event.key === "ArrowDown" && currentIndex >= 0) {
          event.preventDefault();
          options[Math.min(currentIndex + 1, options.length - 1)].focus();
        } else if (event.key === "ArrowUp" && currentIndex >= 0) {
          event.preventDefault();
          if (currentIndex === 0) el("courseTransferFacultySearch").focus();
          else options[currentIndex - 1].focus();
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          hideCourseTransferFacultySuggestions();
          el("courseTransferFacultySearch").focus();
          hideCourseTransferFacultySuggestions();
        }
      });
      el("courseTransferCourses").addEventListener("change", (event) => {
        const select = event.target.closest("[data-course-transfer-assignment]");
        if (!select) return;
        if (select.value) courseTransferAssignments.set(select.dataset.courseTransferAssignment, select.value);
        else courseTransferAssignments.delete(select.dataset.courseTransferAssignment);
        el("courseTransferError").hidden = true;
        renderCourseTransferCourses(select.dataset.courseTransferAssignment);
      });
      el("courseTransferForm").addEventListener("submit", saveCourseTransfer);
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && el("courseTransferDialog").classList.contains("open")) {
          el("courseTransferDialog").classList.remove("open");
        }
      });
      el("dataBackupButton").addEventListener("click", () => {
        showDataBackupOptions();
        el("dataBackupDialog").classList.add("open");
        el("exportDataBackupButton").focus();
      });
      el("closeDataBackupDialog").addEventListener("click", closeDataBackupDialog);
      el("dataBackupDialog").addEventListener("click", (event) => {
        if (event.target === el("dataBackupDialog")) closeDataBackupDialog();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && el("dataBackupDialog").classList.contains("open") && !dataBackupBusy) {
          closeDataBackupDialog();
        }
      });
      el("exportDataBackupButton").addEventListener("click", exportAppBackup);
      el("importDataBackupButton").addEventListener("click", () => el("importDataBackupFile").click());
      el("exportDataBackupAgain").addEventListener("click", exportAppBackup);
      el("importDataBackupAgain").addEventListener("click", () => el("importDataBackupFile").click());
      el("closeDataBackupResult").addEventListener("click", closeDataBackupDialog);
      el("importDataBackupFile").addEventListener("change", async (event) => {
        const input = event.currentTarget;
        const file = input.files && input.files[0];
        input.value = "";
        if (!file) return;
        showDataBackupProgress("Reading and importing your backup...");
        await waitForDataBackupRender();
        try {
          if (await importAppBackup(file)) {
            showDataBackupResult(true, "Backup imported", "Your saved groups, meetings, reminders, and timetable data have been restored.");
          } else {
            showDataBackupOptions();
          }
        } catch (error) {
          console.error("Could not import full timetable backup", error);
          showDataBackupResult(false, "Import failed", error.message || "Could not import full timetable backup.");
        }
      });
      el("manageGroupSelect").addEventListener("change", () => {
        try {
          loadGroupIntoEditor(Number(el("manageGroupSelect").value));
        } catch (error) {
          console.error("Could not load group members", error);
          toast(error.message || "Could not load group members.");
        }
      });
      el("groupSearch").addEventListener("input", renderGroupMembers);
      el("groupMembers").addEventListener("change", (event) => {
        const input = event.target.closest("[data-group-member]");
        if (!input) return;
        input.checked ? draftGroupIds.add(input.dataset.groupMember) : draftGroupIds.delete(input.dataset.groupMember);
        el("groupMemberCount").textContent = `${draftGroupIds.size} selected`;
      });
      el("groupAddAll").addEventListener("click", () => {
        state.people.forEach((person) => draftGroupIds.add(person.id));
        renderGroupMembers();
      });
      el("groupAddCS").addEventListener("click", () => {
        state.people.filter((person) => person.department.toLowerCase() === "cs").forEach((person) => draftGroupIds.add(person.id));
        renderGroupMembers();
      });
      el("groupAddSE").addEventListener("click", () => {
        state.people.filter((person) => person.department.toLowerCase() === "se").forEach((person) => draftGroupIds.add(person.id));
        renderGroupMembers();
      });
      el("groupRemoveAll").addEventListener("click", () => {
        draftGroupIds.clear();
        renderGroupMembers();
      });
      el("cancelDialog").addEventListener("click", () => el("groupDialog").classList.remove("open"));
      el("groupDialog").addEventListener("click", (event) => {
        if (event.target === el("groupDialog")) el("groupDialog").classList.remove("open");
      });
      el("groupForm").addEventListener("submit", (event) => {
        event.preventDefault();
        try {
          const name = el("groupName").value.trim();
          if (!name) { toast("Enter a name for this group."); return; }
          const groups = readSavedGroups();
          const group = { name, ids: [...draftGroupIds] };
          if (groupDialogMode === "create") {
            groups.push(group);
          } else {
            if (!groups[editingGroupIndex]) throw new Error("That saved group could not be found.");
            groups[editingGroupIndex] = group;
          }
          localStorage.setItem("timetable-groups", JSON.stringify(groups));
          el("groupDialog").classList.remove("open");
          renderPeople();
          if (groupDialogMode === "edit") {
            el("groupSelect").value = String(editingGroupIndex);
            setSelected(group.ids, true);
          }
          toast(groupDialogMode === "create" ? "Group created." : "Group updated.");
        } catch (error) {
          console.error("Could not save group", error);
          toast(error.message || "Could not save this group.");
        }
      });
      el("deleteGroupButton").addEventListener("click", () => {
        try {
          if (deleteSavedGroup(editingGroupIndex)) el("groupDialog").classList.remove("open");
        } catch (error) {
          console.error("Could not delete group", error);
          toast(error.message || "Could not delete this group.");
        }
      });
      el("facultyForm").addEventListener("submit", (event) => {
        event.preventDefault();
        showAdminOnlyNotice();
      });
      el("cancelFacultyEdit").addEventListener("click", () => el("facultyDialog").classList.remove("open"));
      el("facultyDialog").addEventListener("click", (event) => {
        if (event.target === el("facultyDialog")) el("facultyDialog").classList.remove("open");
      });
      document.querySelector(".view-toggle").addEventListener("click", (event) => {
        const layoutButton = event.target.closest("[data-layout]");
        if (layoutButton) {
          const nextLayout = layoutButton.dataset.layout;
          if (nextLayout === "substitute") {
            if (state.layout !== "substitute") {
              state.selectedByView[state.view] = new Set(state.selected);
              state.view = "faculty";
              state.selected.clear();
              state.groupTableFacultyIds.clear();
              el("groupSelect").value = "";
              state.query = "";
              el("searchInput").value = "";
            }
          }
          state.layout = nextLayout;
          state.freeOnly = false;
          state.groupTableFacultyIds = new Set(state.selected);
          render();
          return;
        }
        const button = event.target.closest("[data-view]");
        if (!button || (button.dataset.view === state.view && state.layout === "cards")) return;
        const viewChanged = button.dataset.view !== state.view;
        if (viewChanged) state.selectedByView[state.view] = new Set(state.selected);
        state.view = button.dataset.view;
        state.layout = "cards";
        if (viewChanged) {
          state.selected = new Set(state.selectedByView[state.view]);
          state.groupTableFacultyIds = new Set(state.selected);
          el("groupSelect").value = "";
          state.query = "";
          el("searchInput").value = "";
        }
        render();
      });
      el("entryFaculty").addEventListener("focus", renderEntryFacultySuggestions);
      el("entryFaculty").addEventListener("click", renderEntryFacultySuggestions);
      el("entryFaculty").addEventListener("input", () => {
        el("entryFacultyId").value = "";
        customFacultyConfirmed = false;
        toggleNewFacultyFields();
        renderEntryFacultySuggestions();
      });
      el("entryFaculty").addEventListener("keydown", (event) => {
        if (event.key === "Escape") hideEntryFacultySuggestions();
      });
      el("entryFacultyOptions").addEventListener("click", (event) => {
        const addNew = event.target.closest("[data-entry-new]");
        if (addNew) {
          customFacultyConfirmed = true;
          el("entryFacultyId").value = "";
          toggleNewFacultyFields();
          hideEntryFacultySuggestions();
          el("newFacultyDepartment").focus();
          return;
        }
        const option = event.target.closest(".faculty-suggestion");
        if (!option) return;
        if (option.dataset.entryPerson) {
          const person = state.people.find((item) => item.id === option.dataset.entryPerson);
          if (!person) {
            toast("That faculty member is no longer available. Please select again.");
            renderEntryFacultySuggestions();
            return;
          }
          el("entryFaculty").value = person.name;
          el("entryFacultyId").value = person.id;
        }
        customFacultyConfirmed = false;
        toggleNewFacultyFields();
        hideEntryFacultySuggestions();
        el("entryFaculty").focus();
      });
      el("entryDialog").addEventListener("click", (event) => {
        if (!el("entryFacultyPicker").contains(event.target)) hideEntryFacultySuggestions();
      });
      document.addEventListener("focusin", (event) => {
        if (!el("entryFacultyPicker").contains(event.target)) hideEntryFacultySuggestions();
      });
      el("entryForm").addEventListener("submit", (event) => {
        event.preventDefault();
        showAdminOnlyNotice();
      });
      el("cancelEntry").addEventListener("click", () => el("entryDialog").classList.remove("open"));
      el("entryDialog").addEventListener("click", (event) => {
        if (event.target === el("entryDialog")) el("entryDialog").classList.remove("open");
      });
      el("meetingsButton").addEventListener("click", () => {
        activeMeetingId = "";
        setMeetingScreen("list");
        renderMeetings();
        el("meetingPage").hidden = false;
        document.body.classList.add("meeting-open");
      });
      el("meetingFilters").addEventListener("click", (event) => {
        const filterButton = event.target.closest("[data-meeting-filter]");
        if (!filterButton) return;
        activeMeetingFilter = filterButton.dataset.meetingFilter;
        renderMeetings();
      });
      el("toggleMeetingSearch").addEventListener("click", () => {
        el("meetingSearchPanel").hidden = false;
        el("toggleMeetingSearch").hidden = true;
        el("toggleMeetingSearch").setAttribute("aria-expanded", "true");
        el("meetingSearchInput").focus();
      });
      el("meetingSearchInput").addEventListener("input", renderMeetings);
      el("closeMeetingSearch").addEventListener("click", () => {
        el("meetingSearchInput").value = "";
        el("meetingSearchPanel").hidden = true;
        el("toggleMeetingSearch").hidden = false;
        el("toggleMeetingSearch").setAttribute("aria-expanded", "false");
        renderMeetings();
        el("toggleMeetingSearch").focus();
      });
      el("createMeetingButton").addEventListener("click", () => {
        activeMeetingId = "";
        resetMeetingForm();
        el("meetingFormHeading").textContent = "Create a meeting";
        setMeetingScreen("form");
        el("meetingTitle").focus();
      });
      el("backToHome").addEventListener("click", () => {
        el("meetingPage").hidden = true;
        document.body.classList.remove("meeting-open");
      });
      el("meetingForm").addEventListener("submit", (event) => {
        event.preventDefault();
        try {
          const title = el("meetingTitle").value.trim();
          const date = el("meetingDate").value;
          const roomChoice = el("meetingRoom").value;
          const time = roomChoice === otherMeetingLocationValue
            ? el("meetingCustomTime").value
            : el("meetingTime").value;
          const recurrence = editingMeetingId ? "none" : el("meetingRecurrence").value;
          if (!title || !date || !roomChoice || !time) {
            toast("Enter a title, date, room or location, and time.");
            return;
          }
          const occurrenceDates = recurrenceDates(date, recurrence, el("meetingRecurrenceEnd").value);
          const attendeeIds = [...draftMeetingAttendeeIds];
          const wasEditing = Boolean(editingMeetingId);
          const meetings = readMeetings();
          occurrenceDates.forEach((occurrenceDate) => {
            if (roomChoice !== otherMeetingLocationValue) {
              if (!freeMeetingStartTimes(roomChoice, occurrenceDate, attendeeIds, meetings, editingMeetingId).includes(time)) {
                throw new Error(`The room, attendees, or classes conflict on ${meetingDateLabel(occurrenceDate)}. Choose another date, room, or time.`);
              }
              return;
            }
            if (attendeeClassConflicts(attendeeIds, occurrenceDate, time).length ||
              attendeeMeetingConflicts(attendeeIds, occurrenceDate, time, meetings, editingMeetingId).length) {
              throw new Error(`A selected attendee is busy on ${meetingDateLabel(occurrenceDate)} at this time.`);
            }
          });
          const meetingDetails = {
            title,
            time,
            location: roomChoice === otherMeetingLocationValue ? el("meetingLocation").value.trim() : roomChoice,
            agenda: draftMeetingAgenda.map((item) => ({ text: item.text, done: item.done })),
            attendees: attendeeIds,
            notes: el("meetingNotes").value.trim(),
            decisions: el("meetingDecisions").value.trim(),
            tasks: draftMeetingTasks.map((item) => ({ text: item.text, done: item.done })),
            reminderOffsets: selectedReminderOffsets()
          };
          const existingIndex = meetings.findIndex((item) => item.id === editingMeetingId);
          if (editingMeetingId && existingIndex < 0) throw new Error("That meeting could not be found.");
          let savedMeetingId = "";
          if (existingIndex >= 0) {
            const meeting = { ...meetings[existingIndex], ...meetingDetails, date };
            meetings[existingIndex] = meeting;
            savedMeetingId = meeting.id;
            const reminderHistory = JSON.parse(localStorage.getItem("timetable-meeting-reminders") || "{}");
            Object.keys(reminderHistory).forEach((key) => {
              if (key.startsWith(`${meeting.id}:`)) delete reminderHistory[key];
            });
            localStorage.setItem("timetable-meeting-reminders", JSON.stringify(reminderHistory));
          } else {
            const seriesId = recurrence === "none"
              ? ""
              : `series-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const createdMeetings = occurrenceDates.map((occurrenceDate) => ({
              id: `meeting-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              ...meetingDetails,
              date: occurrenceDate,
              ...(seriesId ? { seriesId, seriesFrequency: recurrence, seriesEnd: occurrenceDates[occurrenceDates.length - 1] } : {})
            }));
            meetings.push(...createdMeetings);
            savedMeetingId = createdMeetings[0].id;
          }
          localStorage.setItem("timetable-meetings", JSON.stringify(meetings));
          activeMeetingId = savedMeetingId;
          resetMeetingForm();
          renderMeetings();
          toast(wasEditing
            ? "Meeting updated."
            : occurrenceDates.length > 1
            ? `${occurrenceDates.length} recurring meetings saved.`
            : "Meeting saved.");
          checkMeetingReminders();
        } catch (error) {
          console.error("Could not save meeting", error);
          toast(error.message || "Could not save this meeting.");
        }
      });
      el("cancelMeetingEdit").addEventListener("click", () => {
        resetMeetingForm("list");
      });
      el("meetingDate").addEventListener("change", () => {
        updateRecurrenceEndMinimum();
        updateMeetingAvailability();
      });
      el("meetingDate").addEventListener("click", () => {
        if (typeof el("meetingDate").showPicker === "function") {
          try {
            el("meetingDate").showPicker();
          } catch (error) {
            // The browser may open the native picker automatically.
          }
        }
      });
      el("meetingRecurrenceEnd").addEventListener("click", () => {
        if (typeof el("meetingRecurrenceEnd").showPicker === "function") {
          try {
            el("meetingRecurrenceEnd").showPicker();
          } catch (error) {
            // The browser may open the native picker automatically.
          }
        }
      });
      el("meetingRoom").addEventListener("change", () => updateMeetingAvailability());
      el("meetingTime").addEventListener("change", () => syncMeetingSelectPicker("meetingTime"));
      el("meetingRecurrence").addEventListener("change", updateMeetingRecurrenceFields);
      document.addEventListener("click", (event) => {
        const trigger = event.target.closest(".meeting-compact-picker-trigger");
        if (trigger) {
          const selectId = trigger.closest(".meeting-compact-picker").dataset.selectId;
          const isOpen = trigger.getAttribute("aria-expanded") === "true";
          setMeetingSelectMenuOpen(selectId, !isOpen, false);
          return;
        }

        const option = event.target.closest("[data-meeting-picker-option]");
        if (!option) return;
        const picker = option.closest(".meeting-compact-picker");
        const select = el(picker.dataset.selectId);
        select.selectedIndex = Number(option.dataset.meetingPickerOption);
        syncMeetingSelectPicker(select.id);
        setMeetingSelectMenuOpen(select.id, false, false);
        select.dispatchEvent(new Event("change", { bubbles: true }));
        picker.querySelector(".meeting-compact-picker-trigger").focus();
      });
      document.addEventListener("keydown", (event) => {
        const trigger = event.target.closest(".meeting-compact-picker-trigger");
        if (trigger && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          event.preventDefault();
          const selectId = trigger.closest(".meeting-compact-picker").dataset.selectId;
          setMeetingSelectMenuOpen(selectId, true, false);
          const options = [...el(`${selectId}Listbox`).querySelectorAll("[data-meeting-picker-option]")];
          const selected = options.find((option) => option.getAttribute("aria-selected") === "true");
          (selected || (event.key === "ArrowUp" ? options[options.length - 1] : options[0]))?.focus();
          return;
        }

        const option = event.target.closest("[data-meeting-picker-option]");
        if (!option) return;
        const picker = option.closest(".meeting-compact-picker");
        const select = el(picker.dataset.selectId);
        const options = [...el(`${select.id}Listbox`).querySelectorAll("[data-meeting-picker-option]")];
        const index = options.indexOf(option);
        if (event.key === "Escape") {
          event.preventDefault();
          setMeetingSelectMenuOpen(select.id, false, false);
          picker.querySelector(".meeting-compact-picker-trigger").focus();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
          event.preventDefault();
          const nextIndex = event.key === "Home"
            ? 0
            : event.key === "End"
            ? options.length - 1
            : (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
          options[nextIndex].focus();
        }
      });
      document.addEventListener("pointerdown", (event) => {
        document.querySelectorAll(".meeting-compact-picker").forEach((picker) => {
          if (!picker.contains(event.target)) {
            setMeetingSelectMenuOpen(picker.dataset.selectId, false, false);
          }
        });
      });
      document.addEventListener("focusin", (event) => {
        document.querySelectorAll(".meeting-compact-picker").forEach((picker) => {
          if (!picker.contains(event.target)) {
            setMeetingSelectMenuOpen(picker.dataset.selectId, false, false);
          }
        });
      });
      el("meetingAttendeeSearch").addEventListener("input", renderMeetingAttendees);
      el("meetingSavedGroupTrigger").addEventListener("click", () => {
        const isOpen = el("meetingSavedGroupTrigger").getAttribute("aria-expanded") === "true";
        setMeetingSavedGroupMenuOpen(!isOpen, false);
      });
      el("meetingSavedGroupTrigger").addEventListener("keydown", (event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        setMeetingSavedGroupMenuOpen(true, false);
        const options = [...el("meetingSavedGroupOptions").querySelectorAll("[data-group-option]")];
        const selected = options.find((option) => option.getAttribute("aria-selected") === "true");
        (selected || (event.key === "ArrowUp" ? options[options.length - 1] : options[0]))?.focus();
      });
      el("meetingSavedGroupOptions").addEventListener("click", (event) => {
        const option = event.target.closest("[data-group-option]");
        if (!option) return;
        el("meetingSavedGroup").value = option.dataset.groupOption;
        setMeetingSavedGroupMenuOpen(false, false);
        el("meetingSavedGroup").dispatchEvent(new Event("change", { bubbles: true }));
        el("meetingSavedGroupTrigger").focus();
      });
      el("meetingSavedGroupOptions").addEventListener("keydown", (event) => {
        const option = event.target.closest("[data-group-option]");
        if (!option) return;
        const options = [...el("meetingSavedGroupOptions").querySelectorAll("[data-group-option]")];
        const index = options.indexOf(option);
        if (event.key === "Escape") {
          event.preventDefault();
          setMeetingSavedGroupMenuOpen(false, false);
          el("meetingSavedGroupTrigger").focus();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
          event.preventDefault();
          const nextIndex = event.key === "Home"
            ? 0
            : event.key === "End"
            ? options.length - 1
            : (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
          options[nextIndex].focus();
        }
      });
      document.addEventListener("pointerdown", (event) => {
        if (!el("meetingSavedGroupPicker").contains(event.target)) {
          setMeetingSavedGroupMenuOpen(false, false);
        }
      });
      document.addEventListener("focusin", (event) => {
        if (!el("meetingSavedGroupPicker").contains(event.target)) {
          setMeetingSavedGroupMenuOpen(false, false);
        }
      });
      el("clearMeetingAttendees").addEventListener("click", () => {
        draftMeetingAttendeeIds.clear();
        el("meetingSavedGroup").value = "";
        syncMeetingSavedGroupPicker();
        renderMeetingAttendees();
        updateMeetingAvailability();
      });
      el("meetingAttendeeList").addEventListener("change", (event) => {
        const input = event.target.closest("[data-meeting-attendee]");
        if (!input) return;
        el("meetingSavedGroup").value = "";
        syncMeetingSavedGroupPicker();
        if (input.checked) draftMeetingAttendeeIds.add(input.dataset.meetingAttendee);
        else draftMeetingAttendeeIds.delete(input.dataset.meetingAttendee);
        renderMeetingAttendees();
        updateMeetingAvailability();
      });
      el("meetingSavedGroup").addEventListener("change", () => {
        syncMeetingSavedGroupPicker();
        const selectedIndex = el("meetingSavedGroup").value;
        if (!selectedIndex) return;
        try {
          const group = readSavedGroups()[Number(selectedIndex)];
          if (!group) throw new Error("That saved group could not be found.");
          draftMeetingAttendeeIds = new Set(
            group.ids.filter((id) => state.people.some((person) => person.id === id))
          );
          renderMeetingAttendees();
          updateMeetingAvailability();
        } catch (error) {
          console.error("Could not select meeting attendee group", error);
          el("meetingSavedGroup").value = "";
          syncMeetingSavedGroupPicker();
          toast(error.message || "Could not select that group.");
        }
      });
      el("meetingCustomTime").addEventListener("change", () => updateMeetingAvailability());
      el("addAgendaItem").addEventListener("click", () => {
        const text = el("agendaItemInput").value.trim();
        if (!text) {
          toast("Enter an agenda item first.");
          el("agendaItemInput").focus();
          return;
        }
        draftMeetingAgenda.push({ text, done: false });
        el("agendaItemInput").value = "";
        renderAgendaDraft();
        el("agendaItemInput").focus();
      });
      el("agendaItemInput").addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        el("addAgendaItem").click();
      });
      el("meetingAgendaDraft").addEventListener("change", (event) => {
        const input = event.target.closest("[data-draft-agenda-index]");
        if (!input) return;
        const index = Number(input.dataset.draftAgendaIndex);
        if (!draftMeetingAgenda[index]) {
          toast("That agenda item could not be found.");
          return;
        }
        draftMeetingAgenda[index].done = input.checked;
        renderAgendaDraft();
      });
      el("meetingAgendaDraft").addEventListener("click", (event) => {
        const button = event.target.closest("[data-remove-draft-agenda]");
        if (!button) return;
        draftMeetingAgenda.splice(Number(button.dataset.removeDraftAgenda), 1);
        renderAgendaDraft();
      });
      const addMeetingTask = () => {
        const text = el("meetingTaskInput").value.trim();
        if (!text) {
          toast("Enter a follow-up task first.");
          el("meetingTaskInput").focus();
          return;
        }
        draftMeetingTasks.push({ text, done: false });
        el("meetingTaskInput").value = "";
        renderMeetingTasksDraft();
        el("meetingTaskInput").focus();
      };
      el("addMeetingTask").addEventListener("click", addMeetingTask);
      el("meetingTaskInput").addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        addMeetingTask();
      });
      el("meetingTaskDraft").addEventListener("change", (event) => {
        const input = event.target.closest("[data-draft-task-index]");
        if (!input) return;
        const task = draftMeetingTasks[Number(input.dataset.draftTaskIndex)];
        if (!task) {
          toast("That follow-up task could not be found.");
          return;
        }
        task.done = input.checked;
        renderMeetingTasksDraft();
      });
      el("meetingTaskDraft").addEventListener("click", (event) => {
        const button = event.target.closest("[data-remove-draft-task]");
        if (!button) return;
        draftMeetingTasks.splice(Number(button.dataset.removeDraftTask), 1);
        renderMeetingTasksDraft();
      });
      el("meetingList").addEventListener("click", (event) => {
        const toggleButton = event.target.closest("[data-toggle-meeting]");
        const editButton = event.target.closest("[data-edit-meeting]");
        const deleteButton = event.target.closest("[data-delete-meeting]");
        if (!toggleButton && !editButton && !deleteButton) return;
        try {
          if (editButton) {
            editMeeting(editButton.dataset.editMeeting);
          } else if (deleteButton) {
            deleteMeeting(deleteButton.dataset.deleteMeeting);
          } else {
            activeMeetingId = activeMeetingId === toggleButton.dataset.toggleMeeting
              ? ""
              : toggleButton.dataset.toggleMeeting;
            renderMeetings();
          }
        } catch (error) {
          console.error("Could not update meeting", error);
          toast(error.message || "Could not update this meeting.");
        }
      });
      el("meetingList").addEventListener("change", (event) => {
        const agendaInput = event.target.closest("[data-meeting-agenda-id]");
        const taskInput = event.target.closest("[data-meeting-task-id]");
        const input = agendaInput || taskInput;
        if (!input) return;
        try {
          const meetings = readMeetings();
          const meetingId = agendaInput ? input.dataset.meetingAgendaId : input.dataset.meetingTaskId;
          const index = Number(agendaInput ? input.dataset.meetingAgendaIndex : input.dataset.meetingTaskIndex);
          const meeting = meetings.find((item) => item.id === meetingId);
          const item = meeting && (agendaInput ? meeting.agenda[index] : meeting.tasks[index]);
          if (!item) throw new Error(agendaInput ? "That agenda item could not be found." : "That follow-up task could not be found.");
          item.done = input.checked;
          localStorage.setItem("timetable-meetings", JSON.stringify(meetings));
          renderMeetings();
        } catch (error) {
          console.error("Could not update meeting checklist", error);
          toast(error.message || "Could not update this meeting checklist.");
        }
      });
      el("enableMeetingNotifications").addEventListener("click", async () => {
        if (!("Notification" in window)) {
          toast("Browser notifications are not supported here. In-page reminders will still work.");
          return;
        }
        try {
          const permission = await Notification.requestPermission();
          renderMeetingNotificationButton();
          toast(permission === "granted"
            ? "Browser meeting notifications enabled."
            : "Permission was not granted. In-page reminders will still work.");
        } catch (error) {
          console.error("Could not request notification permission", error);
          toast("Could not enable browser notifications.");
        }
      });
      window.addEventListener("beforeinstallprompt", (event) => {
        event.preventDefault();
        installPromptEvent = event;
      });
      el("installAppButton").addEventListener("click", async () => {
        if (!installPromptEvent) {
          toast("Install over HTTPS, then use your browser menu → Install app or Add to Home Screen. On iPhone/iPad, use Share → Add to Home Screen.");
          return;
        }
        try {
          await installPromptEvent.prompt();
          const choice = await installPromptEvent.userChoice;
          toast(choice.outcome === "accepted" ? "App installation started." : "App installation was cancelled.");
        } catch (error) {
          console.error("Could not prompt to install the app", error);
          toast("Could not start app installation. Try your browser menu.");
        } finally {
          installPromptEvent = null;
        }
      });
      window.addEventListener("appinstalled", () => {
        installPromptEvent = null;
        toast("FOC Timetable is installed.");
      });
      el("shareButton").addEventListener("click", async () => {
        updateUrl();
        try {
          await navigator.clipboard.writeText(window.location.href);
          toast("Share link copied.");
        } catch (error) {
          window.prompt("Copy this share link:", window.location.href);
        }
      });

      window.addEventListener("offline", () => toast("You're offline. The cached timetable is still available."));
      window.addEventListener("online", () => toast("You're back online."));
      const supportsServiceWorkerOrigin = window.isSecureContext &&
        (window.location.protocol === "https:" || window.location.protocol === "http:");
      if ("serviceWorker" in navigator && supportsServiceWorkerOrigin) {
        window.addEventListener("load", () => {
          navigator.serviceWorker.register("./service-worker.js").catch((error) => {
            console.error("Could not enable offline support", error);
            toast("Offline support could not be enabled. Use HTTPS or localhost.");
          });
        });
      } else if (window.location.protocol === "file:") {
        window.addEventListener("load", () => {
          toast("Offline support needs HTTPS or localhost; it cannot run from a file.");
        });
      }

      restoreTimetableSnapshot();
      readUrl();
      state.groupTableFacultyIds = new Set(state.selected);
      el("customStart").value = state.customStart;
      el("customEnd").value = state.customEnd;
      render();
      renderAgendaDraft();
      renderMeetings();
      checkMeetingReminders();
      window.setInterval(checkMeetingReminders, 60_000);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) checkMeetingReminders();
      });
      window.addEventListener("storage", (event) => {
        if (event.key === "timetable-meetings") renderMeetings();
      });
    })();
