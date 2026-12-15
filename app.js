    (() => {
      const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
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
        layout: "cards",
        query: "",
        freeOnly: false,
        customStart: "08:00",
        customEnd: "17:00",
        dataLabel: "FOC Fall 2026",
        manualEntryCount: 0
      };
      let groupDialogMode = "create";
      let editingGroupIndex = -1;
      let draftGroupIds = new Set();
      let customFacultyConfirmed = false;
      const el = (id) => document.getElementById(id);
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
        layout.style.setProperty("--filter-heading-size", `${(12 + headingScale * 3).toFixed(2)}px`);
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
      const toast = (message) => {
        el("toast").textContent = message;
        el("toast").classList.add("show");
        window.clearTimeout(toast.timer);
        toast.timer = window.setTimeout(() => el("toast").classList.remove("show"), 2400);
      };
      const showAdminOnlyNotice = () => toast("Only admin can make changes, thank you!");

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

      function restoreTimetableSnapshot() {
        try {
          const stored = localStorage.getItem("timetable-user-schedule");
          if (!stored) return;
          const snapshot = JSON.parse(stored);
          const validRows = snapshot && Array.isArray(snapshot.rows) && snapshot.rows.every((row) =>
            row && row.id && row.name && row.department && days.includes(row.day) && row.start && row.end && row.course && row.room
          );
          const validPeople = snapshot && Array.isArray(snapshot.people) && snapshot.people.every((person) =>
            person && person.id && person.name && person.department
          );
          if (!validRows || !validPeople || typeof snapshot.dataLabel !== "string") {
            throw new Error("Saved timetable data has an invalid format.");
          }
          state.rows = snapshot.rows;
          state.people = snapshot.people;
          state.dataLabel = snapshot.dataLabel;
          const storedManualCount = Number.isInteger(snapshot.manualEntryCount) ? snapshot.manualEntryCount : 0;
          const taggedManualCount = state.rows.filter((row) => row.manuallyAdded === true).length;
          const legacyManualCount = Math.max(0, storedManualCount - taggedManualCount);
          if (legacyManualCount) {
            state.rows.filter((row) => row.manuallyAdded !== true).slice(-legacyManualCount)
              .forEach((row) => { row.manuallyAdded = true; });
          }
          state.manualEntryCount = state.rows.filter((row) => row.manuallyAdded === true).length;
        } catch (error) {
          console.error("Could not restore timetable changes", error);
          toast("Saved timetable data could not be loaded. Import the Excel file again.");
        }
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
          return state.people.filter((person) =>
            person.name.toLowerCase().includes(state.query.toLowerCase()) ||
            person.department.toLowerCase().includes(state.query.toLowerCase()) ||
            person.id.toLowerCase().includes(state.query.toLowerCase()) ||
            state.rows.some((row) =>
              row.id === person.id &&
              [row.courseCode, row.course, row.classId, row.room].some((value) =>
                String(value || "").toLowerCase().includes(state.query.toLowerCase())
              )
            )
          );
        }
        return roomOptions().filter((room) => room.name.toLowerCase().includes(state.query.toLowerCase()));
      }

      function roomOptions() {
        return [...new Set(state.rows.map((row) => row.room).filter(Boolean))]
          .sort()
          .map((room) => ({ id: room, name: room, department: "Room" }));
      }

      function renderPeople() {
        const options = currentOptions();
        const isFaculty = state.view === "faculty";
        el("entityHeading").textContent = isFaculty ? "Faculty" : "Rooms";
        el("selectionCount").textContent = `${state.selected.size} selected`;
        el("everyoneButton").hidden = !isFaculty;
        el("csButton").hidden = !isFaculty;
        el("seButton").hidden = !isFaculty;
        el("savedGroupsDisclosure").hidden = !isFaculty;
        el("groupSelect").hidden = !isFaculty;
        el("saveGroupButton").hidden = !isFaculty;
        el("manageGroupsButton").hidden = !isFaculty;
        el("groupTableButton").hidden = !isFaculty;
        el("roomTableButton").hidden = isFaculty;
        el("searchInput").placeholder = isFaculty ? "Search faculty, course or room" : "Find a room";
        el("peopleList").setAttribute("aria-label", isFaculty ? "Select faculty" : "Select rooms");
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
        const selectedValue = select.value;
        let groups;
        try {
          groups = readSavedGroups();
        } catch (error) {
          console.error("Could not read saved groups", error);
          select.innerHTML = `<option value="">Saved groups unavailable</option>`;
          return;
        }
        select.innerHTML = groups.length
          ? `<option value="">Choose a saved group</option>${groups.map((group, index) => `<option value="${index}">${esc(group.name)}</option>`).join("")}`
          : `<option value="">No saved groups yet</option>`;
        if (selectedValue && groups[Number(selectedValue)]) select.value = selectedValue;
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
          </style></head><body>
          <header><p class="eyebrow">${entityName} timetable</p><h1>Common Free Time</h1>
            <p>${term} · Everyone listed below is free during these windows.</p></header>
          <div class="meta"><span>${people.length} ${people.length === 1 ? entityLabel : entityPlural}</span><span>${selectedDays.map(esc).join(", ")}</span><span>${esc(prettyTime(start))}–${esc(prettyTime(end))}</span><span>10-minute gaps excluded</span></div>
          <section class="faculty"><h2>Included ${entityName.toLowerCase()}</h2><ul>${entityList}</ul></section>
          ${state.view === "faculty" ? `<section class="availability"><h2>Shared availability</h2>${missingMessage}</section>` : ""}
          ${individualRoomAvailability}
          ${availabilityTable}
          <footer>Generated ${generatedAt} · Timetable Finder</footer>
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
        const matchingRows = selectedDays.flatMap((day) => classRowsFor(person.id, day));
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
          `<span class="class-pill" title="${esc(row.classId)}"><strong>${esc(row.day)} ${esc(prettyTime(row.start))}</strong> · <strong>${esc(row.courseCode)}</strong> ${esc(row.course)}${state.view === "faculty" ? ` · ${esc(row.room)}` : ` · ${esc(row.name)}`}</span>`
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

      function renderResults() {
        const selected = currentOptions().filter((person) => state.selected.has(person.id));
        const free = selected.filter((person) => !hasClassesInRange(person));
        const available = state.freeOnly ? free : selected;
        const selectedDays = [...state.selectedDays];
        const { start, end } = range();
        const dayLabel = selectedDays.length === 1 ? selectedDays[0] : selectedDays.length === days.length ? "Whole week" : `${selectedDays.length} days`;
        const availabilityTitle = state.layout === "group"
          ? `${state.view === "faculty" ? "Faculty" : "Room"} Availability Table`
          : `${state.view === "faculty" ? "Faculty" : "Room"} availability`;
        const groupSelect = el("groupSelect");
        const groupName = state.view === "faculty" && groupSelect.value
          ? groupSelect.options[groupSelect.selectedIndex].textContent.trim()
          : "";
        el("resultsGroupName").textContent = groupName;
        el("resultsGroupName").hidden = !groupName;
        el("resultsTitle").textContent = availabilityTitle;
        el("resultsMeta").textContent = `${state.freeOnly ? `${free.length} free shown · ${selected.length} selected` : `${selected.length} selected · ${free.length} free`} · ${dayLabel} · ${prettyTime(start)}–${prettyTime(end)}`;
        const info = window.TIMETABLE_DATA;
        el("subtitle").textContent = state.dataLabel === "FOC Fall 2026"
          ? `${info.term} · ${state.people.length} faculty · ${state.rows.length} classes`
          : `Timetable Finder · ${state.dataLabel}`;
        el("freeOnly").checked = state.freeOnly;
        if (!available.length && selected.length && state.freeOnly) {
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
        if (state.layout === "group") url.searchParams.set("layout", "group");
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
        state.layout = params.get("layout") === "group" ? "group" : "cards";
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
        state.selectedDays.has(day) ? state.selectedDays.delete(day) : state.selectedDays.add(day);
        if (!state.selectedDays.size) state.selectedDays.add(day);
        render();
      });
      document.querySelectorAll("[data-day-set]").forEach((button) => button.addEventListener("click", () => {
        const set = button.dataset.daySet;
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
        input.checked ? state.selected.add(input.dataset.person) : state.selected.delete(input.dataset.person);
        state.groupTableFacultyIds = new Set(state.selected);
        renderResults();
        el("selectionCount").textContent = `${state.selected.size} selected`;
        renderSelectedFaculty();
        pulseSaveGroupButton();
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
        const input = event.target.closest("[data-group-table-faculty]");
        if (!input) return;
        input.checked
          ? state.groupTableFacultyIds.add(input.dataset.groupTableFaculty)
          : state.groupTableFacultyIds.delete(input.dataset.groupTableFaculty);
        renderResults();
      });
      el("cards").addEventListener("click", (event) => {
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
      el("everyoneButton").addEventListener("click", () => setSelected(state.people.map((person) => person.id)));
      el("csButton").addEventListener("click", () => setSelected(state.people.filter((person) => person.department.toLowerCase() === "cs").map((person) => person.id)));
      el("seButton").addEventListener("click", () => setSelected(state.people.filter((person) => person.department.toLowerCase() === "se").map((person) => person.id)));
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
          const groups = readSavedGroups();
          const group = groups[editingGroupIndex];
          if (!group) throw new Error("That saved group could not be found.");
          if (!window.confirm(`Delete the group "${group.name}"?`)) return;
          groups.splice(editingGroupIndex, 1);
          localStorage.setItem("timetable-groups", JSON.stringify(groups));
          el("groupDialog").classList.remove("open");
          el("groupSelect").value = "";
          renderPeople();
          toast("Group deleted.");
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
          state.layout = layoutButton.dataset.layout;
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
      if ("serviceWorker" in navigator && window.isSecureContext) {
        window.addEventListener("load", () => {
          navigator.serviceWorker.register("./service-worker.js").catch((error) => {
            console.error("Could not enable offline support", error);
            toast("Offline support could not be enabled on this device.");
          });
        });
      }

      restoreTimetableSnapshot();
      readUrl();
      state.groupTableFacultyIds = new Set(state.selected);
      el("customStart").value = state.customStart;
      el("customEnd").value = state.customEnd;
      render();
    })();