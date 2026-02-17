// ==========================
// IndexedDB Setup
// ==========================

let db;

const request = indexedDB.open("QuietBookDB", 1);

request.onupgradeneeded = function (event) {
    db = event.target.result;

    if (!db.objectStoreNames.contains("entries")) {
        const store = db.createObjectStore("entries", {
            keyPath: "id",
            autoIncrement: true
        });
        store.createIndex("date", "date", { unique: false });
    }
};

request.onsuccess = function (event) {
    db = event.target.result;
    renderEntry(); // load entries after DB ready
    renderGrid();
};

request.onerror = function () {
    console.error("Database failed to open");
};
function getAllEntries(callback) {
    const transaction = db.transaction("entries", "readonly");
    const store = transaction.objectStore("entries");
    const request = store.getAll();

    request.onsuccess = () => {
        const sorted = request.result.sort((a, b) =>
            new Date(b.date) - new Date(a.date)
        );
        callback(sorted);
    };
}

function addEntry(entry, callback) {
    const transaction = db.transaction("entries", "readwrite");
    const store = transaction.objectStore("entries");
    store.add(entry).onsuccess = callback;
}

function updateEntry(entry, callback) {
    const transaction = db.transaction("entries", "readwrite");
    const store = transaction.objectStore("entries");
    store.put(entry).onsuccess = callback;
}

function deleteEntryFromDB(id, callback) {
    const transaction = db.transaction("entries", "readwrite");
    const store = transaction.objectStore("entries");
    store.delete(id).onsuccess = callback;
}

const toolbarOptions = [
    [{ font: [] }],
    [{ header: [1, 2, 3, 4, 5, 6, false] }],
    [{ size: ['small', false, 'large', 'huge'] }],
    [{ align: [] }],
    ['bold', 'italic', 'underline', 'strike'],
    ['blockquote', 'code-block'],
    [{ color: [] }, { background: [] }],
    [{ list: 'ordered' }, { list: 'bullet' }, { list: 'check' }],
    [{ indent: '-1' }, { indent: '+1' }],
    [{ script: 'sub' }, { script: 'super' }],
    ['link', 'image', 'video'],
    ['clean']
];

const quill = new Quill('#editor', {
    theme: 'snow',
    modules: { toolbar: toolbarOptions }
});

// Reader elements (right book)
const entryDisplay = document.getElementById("entryDisplay");
const pageIndicator = document.getElementById("pageIndicator");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");

let editingIndex = null;
let currentIndex = 0;

let searchQuery = "";
let cachedEntries = [];

let selectedYear = "";
let selectedMonth = "";
let selectedDay = "";

function applySearch(entries) {
    if (!searchQuery.trim()) return entries;

    const q = searchQuery.toLowerCase();

    return entries.filter(entry =>
        entry.title.toLowerCase().includes(q) ||
        stripHTML(entry.content).includes(q)
    );
}
function stripHTML(html) {
    const div = document.createElement("div");
    div.innerHTML = html;
    return div.textContent.toLowerCase();
}

// -------- Link fix --------
const toolbar = quill.getModule('toolbar');
toolbar.addHandler('link', function () {
    let url = prompt('Enter URL');
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
        url = 'https://' + url;
    }
    quill.format('link', url);
});

quill.root.addEventListener('click', e => {
    if (e.target.tagName === 'A') {
        e.target.target = '_blank';
    }
});

// -------- Render single entry --------
function renderEntry() {
    getAllEntries(entries => {

        cachedEntries = entries;

        const filteredEntries = applySearch(entries);

        if (filteredEntries.length === 0) {
            entryDisplay.innerHTML = searchQuery
                ? "<em>No matching memories found.</em>"
                : "<em>No memories yet.</em>";
            pageIndicator.textContent = "";
            return;
        }

        if (currentIndex < 0) currentIndex = 0;
        if (currentIndex > filteredEntries.length - 1) {
            currentIndex = filteredEntries.length - 1;
        }

        const entry = filteredEntries[currentIndex];

        const d = new Date(entry.date);
        const date =
            d.toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'long',
                year: 'numeric'
            }) + ', ' +
            d.toLocaleTimeString('en-GB', {
                hour: 'numeric',
                minute: '2-digit',
                hour12: true
            });

        entryDisplay.innerHTML = `
            <h2>${entry.title}</h2>
            <small>${date}</small>
            <div class="entry-content">${entry.content}</div>
            <div class="entry-actions">
                <button onclick="editEntry(${entry.id})">Edit</button>
                <button onclick="deleteEntry(${entry.id})">Delete</button>
            </div>
        `;

        pageIndicator.textContent = `${currentIndex + 1} / ${filteredEntries.length}`;
    });
}



// -------- Flip controls --------
prevBtn.onclick = () => {
    currentIndex--;
    renderEntry();
};

nextBtn.onclick = () => {
    currentIndex++;
    renderEntry();
};

// keyboard arrows
document.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") prevBtn.click();
    if (e.key === "ArrowRight") nextBtn.click();
});

// -------- Save --------
document.getElementById("saveBtn").addEventListener("click", () => {
    const title = document.getElementById("title").value || "Untitled";
    const content = quill.getSemanticHTML();
    const text = quill.getText().trim();

    if (!text) return alert("Empty entry");

    if (editingIndex) {
        // UPDATE (must include id)
        const entry = {
            id: editingIndex,
            title,
            content,
            date: new Date().toISOString()
        };

        updateEntry(entry, () => {
            editingIndex = null;
            document.getElementById("saveBtn").innerText = "Save";
            quill.setText("");
            document.getElementById("title").value = "";
            renderEntry();
            renderGrid();
        });

    } else {
        // NEW (DO NOT include id)
        const entry = {
            title,
            content,
            date: new Date().toISOString()
        };

        addEntry(entry, () => {
            quill.setText("");
            document.getElementById("title").value = "";
            currentIndex = 0;
            renderEntry();
            renderGrid();
        });
    }
});



// -------- Edit --------
function editEntry(id) {
    const transaction = db.transaction("entries", "readonly");
    const store = transaction.objectStore("entries");

    store.get(id).onsuccess = function (event) {
        const entry = event.target.result;

        document.getElementById("title").value = entry.title;
        quill.clipboard.dangerouslyPasteHTML(entry.content);

        editingIndex = id;
        document.getElementById("saveBtn").innerText = "Update";
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
}


// -------- Clear --------
document.getElementById("clearBtn").addEventListener("click", () => {
    quill.setText("");
    document.getElementById("title").value = "";
    editingIndex = null;
    document.getElementById("saveBtn").innerText = "Save";
});

// -------- Delete --------
function deleteEntry(id) {
    deleteEntryFromDB(id, () => {
        renderEntry();
        renderGrid();
    });
}


// Export button
document.getElementById("exportBtn").addEventListener("click", () => {
    getAllEntries(entries => {
        if (!entries.length) return alert("No entries to export.");

        const blob = new Blob(
            [JSON.stringify(entries)],
            { type: "application/json" }
        );

        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "quiet_book_entries.json";
        a.click();
        URL.revokeObjectURL(url);
    });
});


// Import input
document.getElementById("importInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onload = (event) => {
        try {
            const importedEntries = JSON.parse(event.target.result);

            if (!Array.isArray(importedEntries)) {
                throw new Error("Invalid file format");
            }

            const transaction = db.transaction("entries", "readwrite");
            const store = transaction.objectStore("entries");

            importedEntries.forEach(entry => {
                delete entry.id; // let IndexedDB auto-generate IDs
                store.add(entry);
            });

            transaction.oncomplete = () => {
                currentIndex = 0;
                renderEntry();
                renderGrid();
                alert("Entries imported successfully!");
            };

        } catch (err) {
            alert("Failed to import entries: " + err.message);
        }
    };

    reader.readAsText(file);
});
const deleteAllBtn = document.getElementById("deleteAllBtn");

deleteAllBtn.addEventListener("click", () => {
    const confirmDelete = confirm(
        "Are you sure you want to delete ALL journal entries?\n\nThis cannot be undone."
    );

    if (!confirmDelete) return;

    const transaction = db.transaction(["entries"], "readwrite");
    const store = transaction.objectStore("entries");

    const request = store.clear();

    request.onsuccess = () => {
        alert("All entries deleted.");
        currentIndex = 0;
        renderEntry();
        renderGrid();

    };

    request.onerror = () => {
        alert("Failed to delete entries.");
    };
});
document.getElementById("searchInput").addEventListener("input", (e) => {
    searchQuery = e.target.value;
    currentIndex = 0;
    renderEntry();
});

function filterByDate(entries) {
    return entries.filter(entry => {
        const d = new Date(entry.date);

        if (selectedYear && d.getFullYear().toString() !== selectedYear)
            return false;

        if (selectedMonth && (d.getMonth() + 1).toString() !== selectedMonth)
            return false;

        if (selectedDay && d.getDate().toString() !== selectedDay)
            return false;

        return true;
    });
}

function populateDateFilters(entries) {

    const yearSelect = document.getElementById("yearFilter");
    const monthSelect = document.getElementById("monthFilter");
    const daySelect = document.getElementById("dayFilter");

    const years = new Set();
    const months = new Set();
    const days = new Set();

    entries.forEach(entry => {
        const d = new Date(entry.date);

        years.add(d.getFullYear());

        if (!selectedYear || d.getFullYear().toString() === selectedYear) {
            months.add(d.getMonth() + 1);
        }

        if (
            (!selectedYear || d.getFullYear().toString() === selectedYear) &&
            (!selectedMonth || (d.getMonth() + 1).toString() === selectedMonth)
        ) {
            days.add(d.getDate());
        }
    });

    // YEARS
    yearSelect.innerHTML = '<option value="">All Years</option>';
    [...years].sort((a,b) => b-a).forEach(year => {
        yearSelect.innerHTML += `<option value="${year}">${year}</option>`;
    });

    // MONTHS
    const monthNames = [
        "January","February","March","April","May","June",
        "July","August","September","October","November","December"
    ];

    monthSelect.innerHTML = '<option value="">All Months</option>';
    [...months].sort((a,b) => a-b).forEach(month => {
        monthSelect.innerHTML += `
            <option value="${month}">
                ${monthNames[month - 1]}
            </option>
        `;
    });

    // DAYS
    daySelect.innerHTML = '<option value="">All Days</option>';
    [...days].sort((a,b) => a-b).forEach(day => {
        daySelect.innerHTML += `<option value="${day}">${day}</option>`;
    });

    // Preserve selection
    yearSelect.value = selectedYear;
    monthSelect.value = selectedMonth;
    daySelect.value = selectedDay;
}

function renderGrid() {
    getAllEntries(entries => {

        // ALWAYS rebuild filters from real data
        populateDateFilters(entries);

        const filtered = filterByDate(entries);

        const grid = document.getElementById("entriesGrid");

        if (filtered.length === 0) {
            grid.innerHTML = "<em>No entries for this period.</em>";
            return;
        }

        grid.innerHTML = filtered.map(entry => {

            const d = new Date(entry.date);
            const date = d.toLocaleDateString('en-GB');

            return `
                <div class="entry-card" onclick="openFromGrid(${entry.id})">
                    <h3>${entry.title}</h3>
                    <small>${date}</small>
                    <div class="grid-content">
                        ${entry.content}
                    </div>
                </div>
            `;
        }).join("");
    });
}

function openFromGrid(id) {
    getAllEntries(entries => {
        const index = entries.findIndex(e => e.id === id);
        if (index !== -1) {
            currentIndex = index;
            renderEntry();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    });
}

document.getElementById("yearFilter").addEventListener("change", e => {
    selectedYear = e.target.value;
    selectedMonth = "";
    selectedDay = "";

    getAllEntries(entries => {
        populateDateFilters(entries);
        renderGrid();
    });
});

document.getElementById("monthFilter").addEventListener("change", e => {
    selectedMonth = e.target.value;
    selectedDay = "";

    getAllEntries(entries => {
        populateDateFilters(entries);
        renderGrid();
    });
});

document.getElementById("dayFilter").addEventListener("change", e => {
    selectedDay = e.target.value;
    renderGrid();
});

