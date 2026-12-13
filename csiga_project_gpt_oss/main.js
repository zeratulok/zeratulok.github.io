/**
 * UI handling, game start, difficulty selection and character switching
 */
class GameUI {
    static init() {
        this.intro = document.getElementById('intro-screen');
        this.difficultyScreen = document.getElementById('difficulty-screen');
        this.gameScreen = document.getElementById('game-container');
        this.endScreen = document.getElementById('end-screen');

        this.startBtn = document.getElementById('start-btn');
        this.restartBtn = document.getElementById('restart-btn');
        this.difficultyButtons = document.querySelectorAll('.difficulty-btn');
        this.characterTabs = document.getElementById('character-tabs');
        this.scoreDisplay = document.getElementById('score-display');

        this.startBtn.addEventListener('click', () => this.showDifficulty());
        this.restartBtn.addEventListener('click', () => this.restartGame());
        this.difficultyButtons.forEach(btn => {
            btn.addEventListener('click', () => this.startGame(btn.dataset.difficulty));
        });

        this.setupCharacterTabs();
        this.setActiveScene('adriano');
    }

    static showDifficulty() {
        this.intro.classList.remove('active');
        this.difficultyScreen.classList.add('active');
    }

    static startGame(difficulty) {
        this.difficultyScreen.classList.remove('active');
        this.gameScreen.classList.add('active');

        const canvas = document.getElementById('game-canvas');
        this.engine = new GameEngine(canvas, Scenes, difficulty);
        this.engine.start();

        this.updateScore();
    }

    static restartGame() {
        this.endScreen.classList.remove('active');
        this.intro.classList.add('active');
        // Reset any global state if needed
    }

    static setupCharacterTabs() {
        const characters = ['adriano', 'pali', 'attis', 'gyurka', 'miki', 'sanyi'];
        characters.forEach(name => {
            const tab = document.createElement('div');
            tab.className = 'character-tab';
            tab.textContent = name.charAt(0).toUpperCase();
            tab.dataset.name = name;
            tab.addEventListener('click', () => this.setActiveScene(name));
            this.characterTabs.appendChild(tab);
        });
    }

    static setActiveScene(name) {
        // Switch scene in the engine if available
        if (this.engine) {
            this.engine.currentScene = this.engine.scenes.scenes[name];
            this.engine.player = this.engine.currentScene.player;
            this.engine.enemies = this.engine.currentScene.enemies;
            this.engine.missionCompleted = false;
        }
        console.log('Switch to', name);
    }

    static enableNextCharacter(name) {
        const tab = document.querySelector(`.character-tab[data-name="${name}"]`);
        if (tab) {
            tab.classList.add('inactive');
            tab.textContent = name.charAt(0).toUpperCase() + ' (Done)';
        }
    }

    static updateScore() {
        // Placeholder: simply show 0
        this.scoreDisplay.textContent = 'Score: 0';
    }
}

// Initialize UI once DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    GameUI.init();
});
