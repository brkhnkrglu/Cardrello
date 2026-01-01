/**
 * Cardrello - Main Logic
 * Uses Vanilla JS with LocalStorage for persistence.
 */

// --- Utilities ---
const Utils = {
    generateId: () => Math.random().toString(36).substr(2, 9),

    // Convert file to Base64
    readFileAsDataURL: (file) => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    },

    formatDate: (timestamp) => {
        return new Date(timestamp).toLocaleDateString();
    }
};

// --- State Management ---
const Store = {
    legacyKey: 'cardrello-data',
    projectsKey: 'cardrello-projects',
    boardPrefix: 'cardrello-board-',

    init() {
        // Migration Check
        const legacyData = localStorage.getItem(this.legacyKey);
        if (legacyData) {
            console.log('Migrating legacy data...');
            const newProjectId = Utils.generateId();
            const projectMeta = {
                id: newProjectId,
                title: 'My First Board',
                lastModified: Date.now()
            };

            // Save as new board
            localStorage.setItem(this.boardPrefix + newProjectId, legacyData);

            // Add to projects list
            this.saveProjects([projectMeta]);

            // Remove legacy
            localStorage.removeItem(this.legacyKey);
        }
    },

    getProjects() {
        const data = localStorage.getItem(this.projectsKey);
        return data ? JSON.parse(data) : [];
    },

    saveProjects(projects) {
        localStorage.setItem(this.projectsKey, JSON.stringify(projects));
    },

    addProject(title) {
        const projects = this.getProjects();
        const newProject = {
            id: Utils.generateId(),
            title: title,
            lastModified: Date.now()
        };
        projects.push(newProject);
        this.saveProjects(projects);

        // Initialize empty board for this project
        this.saveBoard(newProject.id, this.getInitialData());

        return newProject;
    },

    deleteProject(id) {
        const projects = this.getProjects().filter(p => p.id !== id);
        this.saveProjects(projects);
        localStorage.removeItem(this.boardPrefix + id);
    },

    getBoard(boardId) {
        const data = localStorage.getItem(this.boardPrefix + boardId);
        if (!data) return this.getInitialData();
        return JSON.parse(data);
    },

    saveBoard(boardId, data) {
        try {
            localStorage.setItem(this.boardPrefix + boardId, JSON.stringify(data));
            // Update last modified
            const projects = this.getProjects();
            const project = projects.find(p => p.id === boardId);
            if (project) {
                project.lastModified = Date.now();
                this.saveProjects(projects);
            }
        } catch (e) {
            alert('Storage full! Cannot save image. Try a smaller image.');
            console.error(e);
        }
    },

    getInitialData() {
        return {
            columns: [
                {
                    id: 'col-1',
                    title: 'To Do',
                    cards: []
                },
                {
                    id: 'col-2',
                    title: 'In Progress',
                    cards: []
                },
                {
                    id: 'col-3',
                    title: 'Done',
                    cards: []
                }
            ]
        };
    }
};

// --- Application Logic ---
class App {
    constructor() {
        Store.init();

        this.currentBoardId = null;
        this.data = null; // Current board data

        this.draggedCardId = null;
        this.sourceColumnId = null;
        this.currentModalColumnId = null;
        this.selectedColor = ''; // For modal

        // Elements
        this.boardEl = document.getElementById('board');
        this.modalOverlay = document.getElementById('modal-overlay');
        this.dashboardView = document.getElementById('dashboard-view');
        this.boardView = document.getElementById('board-view');
        this.backBtn = document.getElementById('back-dashboard-btn');

        this.init();
    }

    init() {
        this.setupEventListeners();
        this.renderDashboard();
    }

    // --- Navigation ---
    showDashboard() {
        this.currentBoardId = null;
        this.data = null;
        this.boardView.classList.add('hidden');
        this.backBtn.classList.add('hidden');
        this.dashboardView.classList.remove('hidden');
        this.renderDashboard();
    }

    showBoard(boardId) {
        this.currentBoardId = boardId;
        this.data = Store.getBoard(boardId);
        this.dashboardView.classList.add('hidden');
        this.boardView.classList.remove('hidden');
        this.backBtn.classList.remove('hidden');
        this.renderBoard();
    }

    // --- Rendering ---
    renderDashboard() {
        const grid = document.getElementById('projects-grid');
        grid.innerHTML = '';

        const projects = Store.getProjects();

        if (projects.length === 0) {
            grid.innerHTML = '<p style="grid-column: 1/-1; text-align: center; color: var(--text-secondary);">No projects yet. Create one!</p>';
        }

        projects.forEach(project => {
            const card = document.createElement('div');
            card.className = 'project-card';
            card.onclick = (e) => {
                // Prevent click if delete button was clicked
                if (e.target.closest('.delete-project-btn')) return;
                this.showBoard(project.id);
            };

            card.innerHTML = `
                <div class="project-title">${project.title}</div>
                <div class="project-meta">
                    <span>${Utils.formatDate(project.lastModified)}</span>
                    <button class="delete-project-btn" title="Delete Project">
                        <span class="material-icons-round">delete</span>
                    </button>
                </div>
            `;

            // Delete Handler
            card.querySelector('.delete-project-btn').onclick = () => {
                if (confirm(`Delete project "${project.title}"?`)) {
                    Store.deleteProject(project.id);
                    this.renderDashboard();
                }
            };

            grid.appendChild(card);
        });
    }

    renderBoard() {
        this.boardEl.innerHTML = '';

        this.data.columns.forEach(column => {
            const columnEl = this.createColumnElement(column);
            this.boardEl.appendChild(columnEl);
        });
    }

    createColumnElement(column) {
        const colDiv = document.createElement('div');
        colDiv.className = 'column';
        colDiv.dataset.id = column.id;

        // Header
        const header = document.createElement('div');
        header.className = 'column-header';

        const titleInput = document.createElement('input');
        titleInput.className = 'column-title';
        titleInput.value = column.title;
        titleInput.addEventListener('change', (e) => {
            column.title = e.target.value;
            this.save();
        });

        const actions = document.createElement('div');
        actions.className = 'column-actions material-icons-round';
        actions.textContent = 'more_horiz';
        actions.title = 'Delete Column';
        actions.onclick = () => this.deleteColumn(column.id);

        header.appendChild(titleInput);
        header.appendChild(actions);

        // Card List
        const cardList = document.createElement('div');
        cardList.className = 'card-list';
        cardList.dataset.columnId = column.id;

        // Drag Events for List (Drop Zone)
        cardList.addEventListener('dragover', (e) => this.handleDragOver(e));
        cardList.addEventListener('drop', (e) => this.handleDrop(e));

        column.cards.forEach(card => {
            cardList.appendChild(this.createCardElement(card));
        });

        // Footer
        const footer = document.createElement('div');
        footer.className = 'column-footer';

        const addBtn = document.createElement('button');
        addBtn.className = 'add-card-btn';
        addBtn.innerHTML = '<span class="material-icons-round">add</span> Add a card';
        addBtn.onclick = () => this.openAddCardModal(column.id);

        footer.appendChild(addBtn);

        colDiv.appendChild(header);
        colDiv.appendChild(cardList);
        colDiv.appendChild(footer);

        return colDiv;
    }

    createCardElement(card) {
        const cardDiv = document.createElement('div');
        cardDiv.className = 'card';
        // Apply Color Class
        if (card.color) {
            cardDiv.classList.add(`card-color-${card.color}`);
        }

        cardDiv.draggable = true;
        cardDiv.dataset.id = card.id;

        // Drag Events
        cardDiv.addEventListener('dragstart', (e) => {
            this.draggedCardId = card.id;
            // Find source column
            this.sourceColumnId = this.findColumnIdByCardId(card.id);
            cardDiv.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
        });

        cardDiv.addEventListener('dragend', () => {
            cardDiv.classList.remove('dragging');
            this.draggedCardId = null;
            this.sourceColumnId = null;
        });

        // Delete Button
        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'card-actions material-icons-round';
        deleteBtn.textContent = 'close';
        deleteBtn.onclick = (e) => {
            e.stopPropagation();
            this.deleteCard(card.id);
        };
        cardDiv.appendChild(deleteBtn);

        // Image
        if (card.image) {
            const img = document.createElement('img');
            img.src = card.image;
            img.className = 'card-image';
            cardDiv.appendChild(img);
        }

        // Content
        const content = document.createElement('div');
        content.className = 'card-content';

        const title = document.createElement('div');
        title.style.fontWeight = '500';
        title.textContent = card.title;
        content.appendChild(title);

        if (card.description) {
            const desc = document.createElement('div');
            desc.style.fontSize = '0.85rem';
            desc.style.color = 'var(--text-secondary)';
            desc.style.marginTop = '4px';
            desc.textContent = card.description;
            content.appendChild(desc);
        }

        cardDiv.appendChild(content);

        return cardDiv;
    }

    // --- Actions ---
    save() {
        if (this.currentBoardId) {
            Store.saveBoard(this.currentBoardId, this.data);
        }
    }

    addColumn() {
        const newCol = {
            id: Utils.generateId(),
            title: 'New List',
            cards: []
        };
        this.data.columns.push(newCol);
        this.save();
        this.renderBoard();

        // Scroll to new column
        setTimeout(() => {
            this.boardEl.lastElementChild.scrollIntoView({ behavior: 'smooth' });
        }, 100);
    }

    deleteColumn(columnId) {
        if (confirm('Delete this list and all its cards?')) {
            this.data.columns = this.data.columns.filter(c => c.id !== columnId);
            this.save();
            this.renderBoard();
        }
    }

    deleteCard(cardId) {
        this.data.columns.forEach(col => {
            col.cards = col.cards.filter(c => c.id !== cardId);
        });
        this.save();
        this.renderBoard();
    }

    // --- Modal Handling ---
    openAddCardModal(columnId) {
        this.currentModalColumnId = columnId;
        document.getElementById('card-title-input').value = '';
        document.getElementById('card-desc-input').value = '';
        document.getElementById('card-image-input').value = '';
        document.getElementById('image-preview').innerHTML = '';
        document.getElementById('image-preview').classList.add('hidden');

        // Reset Color Selection
        this.selectedColor = '';
        document.querySelectorAll('.color-option').forEach(el => {
            el.classList.remove('selected');
            if (el.dataset.color === '') el.classList.add('selected');
        });

        this.modalOverlay.classList.remove('hidden');
        document.getElementById('card-title-input').focus();
    }

    closeModal() {
        this.modalOverlay.classList.add('hidden');
        this.currentModalColumnId = null;
    }

    async saveCardFromModal() {
        if (!this.currentModalColumnId) return;

        const title = document.getElementById('card-title-input').value.trim();
        const desc = document.getElementById('card-desc-input').value.trim();
        const imageInput = document.getElementById('card-image-input');

        if (!title) return alert('Please enter a title');

        let imageData = null;
        if (imageInput.files && imageInput.files[0]) {
            try {
                imageData = await Utils.readFileAsDataURL(imageInput.files[0]);
            } catch (e) {
                console.error(e);
                return alert('Error reading image');
            }
        }

        const newCard = {
            id: Utils.generateId(),
            title: title,
            description: desc,
            image: imageData,
            color: this.selectedColor
        };

        const column = this.data.columns.find(c => c.id === this.currentModalColumnId);
        if (column) {
            column.cards.push(newCard);
            this.save();
            this.renderBoard();
        }

        this.closeModal();
    }

    // --- Drag and Drop Logic ---
    findColumnIdByCardId(cardId) {
        for (const col of this.data.columns) {
            if (col.cards.find(c => c.id === cardId)) return col.id;
        }
        return null;
    }

    handleDragOver(e) {
        e.preventDefault(); // Allow drop
        const cardList = e.currentTarget;
        const afterElement = this.getDragAfterElement(cardList, e.clientY);
        const draggable = document.querySelector('.dragging');

        if (afterElement == null) {
            cardList.appendChild(draggable);
        } else {
            cardList.insertBefore(draggable, afterElement);
        }
    }

    getDragAfterElement(container, y) {
        const draggableElements = [...container.querySelectorAll('.card:not(.dragging)')];

        return draggableElements.reduce((closest, child) => {
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;

            if (offset < 0 && offset > closest.offset) {
                return { offset: offset, element: child };
            } else {
                return closest;
            }
        }, { offset: Number.NEGATIVE_INFINITY }).element;
    }

    handleDrop(e) {
        e.preventDefault();
        const targetColumnId = e.currentTarget.dataset.columnId;
        const cardId = this.draggedCardId;

        if (!targetColumnId || !cardId) return;

        // 1. Find the card object
        let cardObj = null;
        let sourceCol = null;

        this.data.columns.forEach(col => {
            const found = col.cards.find(c => c.id === cardId);
            if (found) {
                cardObj = found;
                sourceCol = col;
            }
        });

        if (!cardObj || !sourceCol) return;

        // 2. Remove from source
        sourceCol.cards = sourceCol.cards.filter(c => c.id !== cardId);

        // 3. Insert into target at correct index
        const targetCol = this.data.columns.find(c => c.id === targetColumnId);
        const cardList = document.querySelector(`.card-list[data-column-id="${targetColumnId}"]`);
        const cardElements = [...cardList.querySelectorAll('.card')];
        const newIndex = cardElements.findIndex(el => el.dataset.id === cardId);

        if (newIndex >= 0) {
            targetCol.cards.splice(newIndex, 0, cardObj);
        } else {
            targetCol.cards.push(cardObj);
        }

        this.save();
        this.renderBoard();
    }

    setupEventListeners() {
        // Dashboard
        document.getElementById('create-project-btn').addEventListener('click', () => {
            const title = prompt('Enter Project Name:');
            if (title) {
                const project = Store.addProject(title);
                this.renderDashboard();
                this.showBoard(project.id);
            }
        });

        document.getElementById('back-dashboard-btn').addEventListener('click', () => {
            this.showDashboard();
        });

        // Board
        document.getElementById('add-column-btn').addEventListener('click', () => this.addColumn());

        document.getElementById('reset-board-btn').addEventListener('click', () => {
            if (confirm('Reset this board to default?')) {
                Store.saveBoard(this.currentBoardId, Store.getInitialData());
                this.data = Store.getBoard(this.currentBoardId);
                this.renderBoard();
            }
        });

        // Modal Events
        document.querySelector('.close-modal-btn').addEventListener('click', () => this.closeModal());
        document.getElementById('save-card-btn').addEventListener('click', () => this.saveCardFromModal());

        // Close modal on outside click
        this.modalOverlay.addEventListener('click', (e) => {
            if (e.target === this.modalOverlay) this.closeModal();
        });

        // Image Preview
        document.getElementById('card-image-input').addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                const dataUrl = await Utils.readFileAsDataURL(file);
                const preview = document.getElementById('image-preview');
                preview.innerHTML = `<img src="${dataUrl}">`;
                preview.classList.remove('hidden');
            }
        });

        // Color Selection
        document.querySelectorAll('.color-option').forEach(option => {
            option.addEventListener('click', (e) => {
                // Remove selected from all
                document.querySelectorAll('.color-option').forEach(el => el.classList.remove('selected'));
                // Add to clicked
                e.target.classList.add('selected');
                this.selectedColor = e.target.dataset.color;
            });
        });
    }
}

// Start App
document.addEventListener('DOMContentLoaded', () => {
    new App();
});
