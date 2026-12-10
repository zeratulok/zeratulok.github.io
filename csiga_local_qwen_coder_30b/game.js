// CSIGA Game - Main JavaScript File

// Game state variables
let gameState = {
    currentScreen: 'intro', // intro, playing, missionComplete, endGame, outro
    difficulty: 'intermediate',
    currentCharacter: 0,
    score: 0,
    characters: [
        { id: 0, name: 'Adriano', completed: false, location: 'Szeged', objective: 'Buy a csiga', enemies: 'Shoppers', weapon: 'Snails' },
        { id: 1, name: 'Pali', completed: false, location: 'Forest', objective: 'Defend his house', enemies: 'Ants', weapon: 'Anti-pesticide spray' },
        { id: 2, name: 'Attis', completed: false, location: 'Residential area', objective: 'Reach his flat', enemies: 'Attractive women', weapon: 'Clothing items' },
        { id: 3, name: 'Gyurka', completed: false, location: 'Mercedes factory', objective: 'Reach his office', enemies: 'Factory workers', weapon: 'Wrenches' },
        { id: 4, name: 'Miki', completed: false, location: 'Switzerland', objective: 'Reach garage', enemies: 'Flying Toblerones/Whiskey bottles', weapon: 'Banknotes' },
        { id: 5, name: 'Sanyi', completed: false, location: 'Data center', objective: 'Reach mainframe', enemies: 'Colleagues/Robots', weapon: 'Binary code' }
    ],
    player: {
        x: 100,
        y: 300,
        width: 40,
        height: 60,
        speed: 5,
        health: 100,
        currentWeapon: null,
        velocityX: 0,
        velocityY: 0,
        accelerationX: 0,
        accelerationY: 0,
        maxSpeed: 8,
        friction: 0.85
    },
    enemies: [],
    projectiles: [],
    camera: {
        x: 0,
        y: 0
    },
    keys: {
        ArrowLeft: false,
        ArrowRight: false,
        ArrowUp: false,
        ArrowDown: false,
        ' ': false
    }
};

// Store the selected difficulty for consistent enemy speeds
let selectedDifficulty = 'intermediate';
let fixedEnemySpeed = 2; // This will store the actual speed value based on difficulty
let gameLoopId = null; // Track the game loop ID to properly stop it
let outroPhase = 0; // 0: exterior, 1: interior

// DOM Elements
const introScreen = document.getElementById('intro-screen');
const startBtn = document.getElementById('start-btn');
const difficultyButtons = document.querySelectorAll('.difficulty-btn');
const characterTabs = document.getElementById('character-tabs');
const gameCanvas = document.getElementById('game-canvas');
const ctx = gameCanvas.getContext('2d');
const scoreDisplay = document.getElementById('score-display');
const missionCompleteScreen = document.getElementById('mission-complete');
const endGameScreen = document.getElementById('end-game-screen');
const restartBtn = document.getElementById('restart-btn');
const outroScreen = document.getElementById('outro-screen');
const pubExterior = document.getElementById('pub-exterior');
const pubInternal = document.getElementById('pub-internal');
const charactersEntering = document.getElementById('characters-entering');
const charactersSitting = document.getElementById('characters-sitting');
const restartBtnOutro = document.getElementById('restart-btn-outro');

// Set canvas size
gameCanvas.width = window.innerWidth;
gameCanvas.height = window.innerHeight - 80;

// Initialize game
function initGame() {
    createCharacterTabs();
    setupEventListeners();
    startGame();
}

// Create character tabs
function createCharacterTabs() {
    characterTabs.innerHTML = '';
    gameState.characters.forEach((character, index) => {
        const tab = document.createElement('div');
        tab.className = `character-tab ${index === gameState.currentCharacter ? 'active' : ''} ${character.completed ? 'completed' : ''}`;
        tab.dataset.index = index;
        
        // Determine emoji for character
        let characterEmoji = '👤'; // Default human emoji
        if (character.name === 'Adriano') characterEmoji = '🛒';
        else if (character.name === 'Pali') characterEmoji = '🐜';
        else if (character.name === 'Attis') characterEmoji = '💃';
        else if (character.name === 'Gyurka') characterEmoji = '🏭';
        else if (character.name === 'Miki') characterEmoji = '🚗';
        else if (character.name === 'Sanyi') characterEmoji = '💻';
        
        tab.innerHTML = `
            <span>${characterEmoji}</span>
            <span>${character.name}</span>
            ${character.completed ? '<span>✓</span>' : ''}
        `;
        characterTabs.appendChild(tab);
    });
}

// Setup event listeners
function setupEventListeners() {
    startBtn.addEventListener('click', startGame);
    
    difficultyButtons.forEach(button => {
        button.addEventListener('click', () => {
            selectedDifficulty = button.dataset.difficulty;
            gameState.difficulty = selectedDifficulty;
            
            // Set fixed enemy speed based on difficulty
            switch(selectedDifficulty) {
                case 'beginner':
                    fixedEnemySpeed = 2;
                    break;
                case 'intermediate':
                    fixedEnemySpeed = 4;
                    break;
                case 'expert':
                    fixedEnemySpeed = 6;
                    break;
                default:
                    fixedEnemySpeed = 4;
            }
            
            console.log('Difficulty selected:', selectedDifficulty);
            console.log('Fixed enemy speed set to:', fixedEnemySpeed);
            
            // Make selected difficulty button bigger and active
            difficultyButtons.forEach(btn => {
                btn.style.background = '#ffcc00';
                btn.style.transform = 'scale(1)';
            });
            button.style.background = '#ffd740';
            button.style.transform = 'scale(1.1)';
        });
    });
    
    characterTabs.addEventListener('click', (e) => {
        if (e.target.classList.contains('character-tab') && !e.target.classList.contains('completed')) {
            const index = parseInt(e.target.dataset.index);
            gameState.currentCharacter = index;
            createCharacterTabs();
            updateScoreDisplay();
        }
    });
    
    restartBtn.addEventListener('click', () => {
        resetGame();
        introScreen.style.display = 'flex';
        endGameScreen.style.display = 'none';
        outroScreen.style.display = 'none';
    });
    
    restartBtnOutro.addEventListener('click', () => {
        resetGame();
        introScreen.style.display = 'flex';
        outroScreen.style.display = 'none';
    });
    
    // Keyboard controls
    document.addEventListener('keydown', (e) => {
        if (gameState.currentScreen === 'playing') {
            switch(e.key) {
                case 'ArrowLeft':
                    gameState.keys.ArrowLeft = true;
                    break;
                case 'ArrowRight':
                    gameState.keys.ArrowRight = true;
                    break;
                case 'ArrowUp':
                    gameState.keys.ArrowUp = true;
                    break;
                case 'ArrowDown':
                    gameState.keys.ArrowDown = true;
                    break;
                case ' ':
                    fireWeapon();
                    break;
            }
        }
    });
    
    document.addEventListener('keyup', (e) => {
        if (gameState.currentScreen === 'playing') {
            switch(e.key) {
                case 'ArrowLeft':
                    gameState.keys.ArrowLeft = false;
                    break;
                case 'ArrowRight':
                    gameState.keys.ArrowRight = false;
                    break;
                case 'ArrowUp':
                    gameState.keys.ArrowUp = false;
                    break;
                case 'ArrowDown':
                    gameState.keys.ArrowDown = false;
                    break;
            }
        }
    });
    
    // Mobile controls
    document.getElementById('left-btn').addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (gameState.currentScreen === 'playing') gameState.keys.ArrowLeft = true;
    });
    
    document.getElementById('left-btn').addEventListener('touchend', (e) => {
        e.preventDefault();
        if (gameState.currentScreen === 'playing') gameState.keys.ArrowLeft = false;
    });
    
    document.getElementById('right-btn').addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (gameState.currentScreen === 'playing') gameState.keys.ArrowRight = true;
    });
    
    document.getElementById('right-btn').addEventListener('touchend', (e) => {
        e.preventDefault();
        if (gameState.currentScreen === 'playing') gameState.keys.ArrowRight = false;
    });
    
    document.getElementById('up-btn').addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (gameState.currentScreen === 'playing') gameState.keys.ArrowUp = true;
    });
    
    document.getElementById('up-btn').addEventListener('touchend', (e) => {
        e.preventDefault();
        if (gameState.currentScreen === 'playing') gameState.keys.ArrowUp = false;
    });
    
    document.getElementById('down-btn').addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (gameState.currentScreen === 'playing') gameState.keys.ArrowDown = true;
    });
    
    document.getElementById('down-btn').addEventListener('touchend', (e) => {
        e.preventDefault();
        if (gameState.currentScreen === 'playing') gameState.keys.ArrowDown = false;
    });
    
    document.getElementById('fire-btn').addEventListener('touchstart', (e) => {
        e.preventDefault();
        fireWeapon();
    });
    
    document.getElementById('fire-btn').addEventListener('touchend', (e) => {
        e.preventDefault();
    });
}

// Start the game
function startGame() {
    console.log('Starting game with difficulty:', selectedDifficulty);
    console.log('Current character:', gameState.currentCharacter);
    console.log('Fixed enemy speed at start:', fixedEnemySpeed);
    
    // Stop any existing game loop before starting a new one
    if (gameLoopId) {
        cancelAnimationFrame(gameLoopId);
    }
    
    introScreen.style.display = 'none';
    gameState.currentScreen = 'playing';
    resetPlayer();
    generateEnemies();
    console.log('Enemies generated, first enemy speed:', gameState.enemies[0]?.speed);
    gameLoop();
}

// Reset player position
function resetPlayer() {
    gameState.player.x = 100;
    gameState.player.y = 300;
}

// Generate enemies based on difficulty
function generateEnemies() {
    console.log('Generating enemies with fixedEnemySpeed:', fixedEnemySpeed);
    console.log('Selected difficulty:', selectedDifficulty);
    
    let enemyCount;
    
    switch(selectedDifficulty) {
        case 'beginner':
            enemyCount = 3;
            break;
        case 'intermediate':
            enemyCount = 4;
            break;
        case 'expert':
            enemyCount = 5;
            break;
        default:
            enemyCount = 4;
    }
    
    gameState.enemies = [];
    for (let i = 0; i < enemyCount; i++) {
        console.log('Creating enemy with speed:', fixedEnemySpeed);
        gameState.enemies.push({
            x: 300 + Math.random() * 1000,
            y: 200 + Math.random() * 200,
            width: 40,
            height: 40,
            speed: fixedEnemySpeed,
            health: 100,
            type: 'enemy'
        });
    }
}

// Fire weapon
function fireWeapon() {
    if (gameState.currentScreen !== 'playing') return;
    
    // Find the closest enemy to shoot towards
    let closestEnemy = null;
    let closestDistance = Infinity;
    
    gameState.enemies.forEach(enemy => {
        const dx = enemy.x - (gameState.player.x + gameState.player.width);
        const dy = enemy.y - (gameState.player.y + gameState.player.height / 2);
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < closestDistance) {
            closestDistance = distance;
            closestEnemy = enemy;
        }
    });
    
    if (!closestEnemy) return;
    
    // Calculate direction to the closest enemy
    const dx = closestEnemy.x - (gameState.player.x + gameState.player.width);
    const dy = closestEnemy.y - (gameState.player.y + gameState.player.height / 2);
    const distance = Math.sqrt(dx * dx + dy * dy);
    
    // Normalize direction and set projectile speed
    const speed = 8;
    const dirX = dx / distance;
    const dirY = dy / distance;
    
    const projectile = {
        x: gameState.player.x + gameState.player.width,
        y: gameState.player.y + gameState.player.height / 2,
        width: 10,
        height: 5,
        speedX: dirX * speed,
        speedY: dirY * speed,
        damage: 25
    };
    
    gameState.projectiles.push(projectile);
}

// Update score display
function updateScoreDisplay() {
    scoreDisplay.textContent = `Score: ${gameState.score}`;
}

// Reset game state
function resetGame() {
    console.log('Resetting game state');
    console.log('Before reset - fixedEnemySpeed:', fixedEnemySpeed);
    
    gameState.currentScreen = 'intro';
    gameState.currentCharacter = 0;
    gameState.score = 0;
    gameState.characters.forEach(char => char.completed = false);
    gameState.player.health = 100;
    gameState.enemies = [];
    gameState.projectiles = [];
    updateScoreDisplay();
    createCharacterTabs();
    
    console.log('After reset - fixedEnemySpeed:', fixedEnemySpeed);
}

// Game loop
function gameLoop() {
    if (gameState.currentScreen !== 'playing') return;
    
    // Update player movement with acceleration and velocity
    updatePlayerMovement();
    
    // Clear canvas
    ctx.clearRect(0, 0, gameCanvas.width, gameCanvas.height);
    
    // Draw background (simple representation)
    ctx.fillStyle = '#87CEEB';
    ctx.fillRect(0, 0, gameCanvas.width, gameCanvas.height);
    
    // Draw ground
    ctx.fillStyle = '#8B4513';
    ctx.fillRect(0, gameCanvas.height - 50, gameCanvas.width, 50);
    
    // Draw player with emoji
    ctx.font = '40px Arial';
    ctx.fillText('👤', gameState.player.x - gameState.camera.x, gameState.player.y - gameState.camera.y + 40);
    
    // Draw target (goal) for current character
    const currentCharacter = gameState.characters[gameState.currentCharacter];
    if (currentCharacter) {
        // Determine emoji for goal based on character objective
        let goalEmoji = '🎯'; // Default target emoji
        if (currentCharacter.name === 'Adriano') goalEmoji = '🛒';
        else if (currentCharacter.name === 'Pali') goalEmoji = '🏠';
        else if (currentCharacter.name === 'Attis') goalEmoji = '🚪';
        else if (currentCharacter.name === 'Gyurka') goalEmoji = '🏭';
        else if (currentCharacter.name === 'Miki') goalEmoji = '🚗';
        else if (currentCharacter.name === 'Sanyi') goalEmoji = '💻';
        
        // Draw goal with emoji representation
        ctx.font = '40px Arial';
        ctx.fillText(goalEmoji, 800 - gameState.camera.x, 240 - gameState.camera.y);
        
        // Draw objective text below the emoji
        ctx.font = '14px Arial';
        ctx.fillStyle = '#000000';
        ctx.fillText(currentCharacter.objective, 810 - gameState.camera.x, 270 - gameState.camera.y);
    }
    
    // Draw enemies with emoji representation
    gameState.enemies.forEach(enemy => {
        let enemyEmoji = '🐜'; // Default to ant emoji
        if (currentCharacter.name === 'Adriano') enemyEmoji = '🛒';
        else if (currentCharacter.name === 'Pali') enemyEmoji = '🐜';
        else if (currentCharacter.name === 'Attis') enemyEmoji = '💃';
        else if (currentCharacter.name === 'Gyurka') enemyEmoji = '🏭';
        else if (currentCharacter.name === 'Miki') enemyEmoji = '🚗';
        else if (currentCharacter.name === 'Sanyi') enemyEmoji = '💻';
        
        ctx.font = '40px Arial';
        ctx.fillText(enemyEmoji, enemy.x - gameState.camera.x, enemy.y - gameState.camera.y + 40);
    });
    
    // Draw projectiles with emoji representation
    gameState.projectiles.forEach(projectile => {
        ctx.font = '20px Arial';
        ctx.fillText('⚡', projectile.x - gameState.camera.x, projectile.y - gameState.camera.y + 20);
    });
    
    // Update projectiles
    gameState.projectiles = gameState.projectiles.filter(projectile => {
        projectile.x += projectile.speedX;
        projectile.y += projectile.speedY;
        return projectile.x < gameState.camera.x + gameCanvas.width && 
               projectile.x > gameState.camera.x &&
               projectile.y < gameState.camera.y + gameCanvas.height &&
               projectile.y > gameState.camera.y;
    });
    
    // Update enemies (move towards player)
    gameState.enemies.forEach(enemy => {
        // Calculate direction to player
        const dx = gameState.player.x - enemy.x;
        const dy = gameState.player.y - enemy.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        // Normalize and apply speed
        if (distance > 0) {
            enemy.x += (dx / distance) * enemy.speed;
            enemy.y += (dy / distance) * enemy.speed;
        }
        
        // Respawn enemies that go off-screen (only when they're far enough off-screen)
        if (enemy.x < -100 || enemy.x > gameCanvas.width + 100 || 
            enemy.y < -100 || enemy.y > gameCanvas.height + 100) {
            console.log('Enemy respawning at speed:', enemy.speed);
            // Respawn at a position that's visible on the right side
            enemy.x = gameCanvas.width + 50;
            enemy.y = 200 + Math.random() * 200;
        }
    });
    
    // Check collisions
    checkCollisions();
    
    // Continue game loop
    gameLoopId = requestAnimationFrame(gameLoop);
}

// Update player movement with acceleration and velocity
function updatePlayerMovement() {
    // Apply acceleration based on key presses
    if (gameState.keys.ArrowLeft) {
        gameState.player.accelerationX = -0.5;
    } else if (gameState.keys.ArrowRight) {
        gameState.player.accelerationX = 0.5;
    } else {
        gameState.player.accelerationX = 0;
    }
    
    if (gameState.keys.ArrowUp) {
        gameState.player.accelerationY = -0.5;
    } else if (gameState.keys.ArrowDown) {
        gameState.player.accelerationY = 0.5;
    } else {
        gameState.player.accelerationY = 0;
    }
    
    // Update velocity
    gameState.player.velocityX += gameState.player.accelerationX;
    gameState.player.velocityY += gameState.player.accelerationY;
    
    // Apply friction to slow down
    gameState.player.velocityX *= gameState.player.friction;
    gameState.player.velocityY *= gameState.player.friction;
    
    // Limit maximum speed
    if (gameState.player.velocityX > gameState.player.maxSpeed) {
        gameState.player.velocityX = gameState.player.maxSpeed;
    } else if (gameState.player.velocityX < -gameState.player.maxSpeed) {
        gameState.player.velocityX = -gameState.player.maxSpeed;
    }
    
    if (gameState.player.velocityY > gameState.player.maxSpeed) {
        gameState.player.velocityY = gameState.player.maxSpeed;
    } else if (gameState.player.velocityY < -gameState.player.maxSpeed) {
        gameState.player.velocityY = -gameState.player.maxSpeed;
    }
    
    // Update position
    gameState.player.x += gameState.player.velocityX;
    gameState.player.y += gameState.player.velocityY;
    
    // Keep player within bounds
    if (gameState.player.x < 0) gameState.player.x = 0;
    if (gameState.player.y < 0) gameState.player.y = 0;
    if (gameState.player.x > gameCanvas.width - gameState.player.width) {
        gameState.player.x = gameCanvas.width - gameState.player.width;
    }
    if (gameState.player.y > gameCanvas.height - gameState.player.height - 50) {
        gameState.player.y = gameCanvas.height - gameState.player.height - 50;
    }
}

// Check for collisions
function checkCollisions() {
    // Player with enemies
    gameState.enemies.forEach((enemy, index) => {
        if (gameState.player.x < enemy.x + enemy.width &&
            gameState.player.x + gameState.player.width > enemy.x &&
            gameState.player.y < enemy.y + enemy.height &&
            gameState.player.y + gameState.player.height > enemy.y) {
            
            // Player hit by enemy
            gameState.player.health -= 10;
            if (gameState.player.health <= 0) {
                resetPlayer();
                gameState.player.health = 100;
            }
        }
    });
    
    // Projectiles with enemies
    gameState.projectiles.forEach((projectile, pIndex) => {
        gameState.enemies.forEach((enemy, eIndex) => {
            if (projectile.x < enemy.x + enemy.width &&
                projectile.x + projectile.width > enemy.x &&
                projectile.y < enemy.y + enemy.height &&
                projectile.y + projectile.height > enemy.y) {
                
                // Remove projectile and enemy
                gameState.projectiles.splice(pIndex, 1);
                gameState.enemies.splice(eIndex, 1);
                gameState.score += 10;
                updateScoreDisplay();
                
                // Add new enemy with consistent speed (same as defeated enemy)
                const newEnemy = {
                    x: gameCanvas.width + 100,
                    y: 200 + Math.random() * 200,
                    width: 40,
                    height: 40,
                    speed: enemy.speed, // Use the same speed as the defeated enemy
                    health: 100,
                    type: 'enemy'
                };
                gameState.enemies.push(newEnemy);
            }
        });
    });
    
    // Check if mission is completed
    checkMissionCompletion();
}

// Check if current character's mission is completed
function checkMissionCompletion() {
    const currentCharacter = gameState.characters[gameState.currentCharacter];
    
    // Simple target detection (in a real game this would be more complex)
    if (!currentCharacter.completed && 
        gameState.player.x > 800 && 
        gameState.player.y > 200) {
        
        console.log('Mission completed for character:', currentCharacter.name);
        console.log('Current character index:', gameState.currentCharacter);
        console.log('Fixed enemy speed during completion check:', fixedEnemySpeed);
        console.log('Enemies before transition - count:', gameState.enemies.length, 'speeds:', gameState.enemies.map(e => e.speed));
        
        currentCharacter.completed = true;
        missionCompleteScreen.style.display = 'block';
        
        // Hide mission complete after 2 seconds
        setTimeout(() => {
            missionCompleteScreen.style.display = 'none';
            gameState.currentCharacter = (gameState.currentCharacter + 1) % gameState.characters.length;
            console.log('Moving to next character:', gameState.currentCharacter);
            createCharacterTabs();
            
            // Check if all missions are completed
            const allCompleted = gameState.characters.every(char => char.completed);
            if (allCompleted) {
                // Start outro sequence
                startOutroSequence();
            } else {
                console.log('About to start new character - fixedEnemySpeed:', fixedEnemySpeed);
                startGame();
            }
        }, 2000);
    }
}

// Start the outro sequence
function startOutroSequence() {
    gameState.currentScreen = 'outro';
    outroScreen.style.display = 'flex';
    outroPhase = 0;
    
    // Clear any existing characters
    charactersEntering.innerHTML = '';
    charactersSitting.innerHTML = '';
    
    // Create characters for exterior scene
    const characterEmojis = ['👤', '🐜', '💃', '🏭', '🚗', '💻'];
    characterEmojis.forEach((emoji, index) => {
        const charElement = document.createElement('div');
        charElement.className = 'character-emoji';
        charElement.textContent = emoji;
        charElement.style.left = `${-200 + (index * 100)}px`;
        charElement.style.top = `${300 + (index % 2) * 100}px`;
        charactersEntering.appendChild(charElement);
    });
    
    // Animate characters entering
    setTimeout(() => {
        charactersEntering.style.left = '800px';
        outroPhase = 1;
        
        // After entering, show interior scene
        setTimeout(() => {
            showInteriorScene();
        }, 3000);
    }, 500);
}

// Show the interior scene
function showInteriorScene() {
    // Clear exterior
    charactersEntering.innerHTML = '';
    
    // Create characters for interior scene
    const characterEmojis = ['👤', '🐜', '💃', '🏭', '🚗', '💻'];
    characterEmojis.forEach((emoji, index) => {
        const charElement = document.createElement('div');
        charElement.className = 'character-emoji';
        charElement.textContent = emoji;
        charactersSitting.appendChild(charElement);
    });
    
    // Show interior
    pubInternal.classList.remove('hidden');
}

// Initialize the game when page loads
window.addEventListener('load', () => {
    initGame();
    // Ensure intro screen is visible on load
    introScreen.style.display = 'flex';
});

// Handle window resize
window.addEventListener('resize', () => {
    gameCanvas.width = window.innerWidth;
    gameCanvas.height = window.innerHeight - 80;
});
