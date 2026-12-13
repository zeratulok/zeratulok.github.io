// CSIGA Scene Management

// Character Level Definitions
const CharacterLevels = {
    adriano: {
        name: 'Szeged City',
        description: 'Adriano needs to reach the supermarket and buy a csiga',
        playerStart: { x: 100, y: 400 },
        target: { x: 1800, y: 380 },
        enemies: [
            { type: 'shopper', x: 300, y: 400 },
            { type: 'shopper', x: 600, y: 400 },
            { type: 'shopper', x: 900, y: 400 }
        ],
        background: 'city',
        color: '#e74c3c'
    },
    pali: {
        name: 'Forest',
        description: 'Pali needs to reach and defend his wooden house',
        playerStart: { x: 100, y: 400 },
        target: { x: 1800, y: 380 },
        enemies: [
            { type: 'ant', x: 300, y: 400 },
            { type: 'ant', x: 600, y: 400 },
            { type: 'ant', x: 900, y: 400 }
        ],
        background: 'forest',
        color: '#27ae60'
    },
    attis: {
        name: 'Residential Area',
        description: 'Attis needs to reach his flat safely',
        playerStart: { x: 100, y: 400 },
        target: { x: 1800, y: 380 },
        enemies: [
            { type: 'woman', x: 300, y: 400 },
            { type: 'woman', x: 600, y: 400 },
            { type: 'woman', x: 900, y: 400 }
        ],
        background: 'residential',
        color: '#9b59b6'
    },
    gyurka: {
        name: 'Mercedes Factory',
        description: 'Gyurka needs to reach his office',
        playerStart: { x: 100, y: 400 },
        target: { x: 1800, y: 380 },
        enemies: [
            { type: 'worker', x: 300, y: 400 },
            { type: 'worker', x: 600, y: 400 },
            { type: 'worker', x: 900, y: 400 }
        ],
        background: 'factory',
        color: '#3498db'
    },
    miki: {
        name: 'Switzerland',
        description: 'Miki needs to reach his garage containing expensive cars',
        playerStart: { x: 100, y: 400 },
        target: { x: 1800, y: 380 },
        enemies: [
            { type: 'toblerone', x: 300, y: 350 },
            { type: 'whiskey', x: 600, y: 300 },
            { type: 'toblerone', x: 900, y: 350 }
        ],
        background: 'switzerland',
        color: '#f1c40f'
    },
    sanyi: {
        name: 'Server Room',
        description: 'Sanyi needs to reach the mainframe',
        playerStart: { x: 100, y: 400 },
        target: { x: 1800, y: 380 },
        enemies: [
            { type: 'colleague', x: 300, y: 400 },
            { type: 'robot', x: 600, y: 400 },
            { type: 'colleague', x: 900, y: 400 }
        ],
        background: 'server_room',
        color: '#34495e'
    }
};

// Scene Manager
const SceneManager = {
    currentScene: null,
    scenes: {},
    
    addScene: (name, scene) => {
        SceneManager.scenes[name] = scene;
    },
    
    loadScene: (name) => {
        const scene = SceneManager.scenes[name];
        if (scene) {
            SceneManager.currentScene = scene;
            if (scene.init) scene.init();
        }
    },
    
    update: (deltaTime) => {
        if (SceneManager.currentScene && SceneManager.currentScene.update) {
            SceneManager.currentScene.update(deltaTime);
        }
    },
    
    draw: (ctx) => {
        if (SceneManager.currentScene && SceneManager.currentScene.draw) {
            SceneManager.currentScene.draw(ctx);
        }
    }
};

// Add scenes to SceneManager
SceneManager.addScene('intro', {
    init: () => {
        console.log('Intro scene initialized');
    },
    
    update: (deltaTime) => {
        // Intro scene logic
    },
    
    draw: (ctx) => {
        // Draw intro screen
        const width = ctx.canvas.width;
        const height = ctx.canvas.height;
        
        ctx.fillStyle = '#1a1a2e';
        ctx.fillRect(0, 0, width, height);
        
        ctx.fillStyle = '#f1c40f';
        ctx.font = '60px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('CSIGA', width / 2, height / 3);
        
        ctx.fillStyle = '#fff';
        ctx.font = '20px Arial';
        ctx.fillText('A 6-character side-scrolling adventure game', width / 2, height / 2);
    }
});

SceneManager.addScene('game', {
    init: () => {
        console.log('Game scene initialized');
    },
    
    update: (deltaTime) => {
        // Game scene logic
    },
    
    draw: (ctx) => {
        // Draw game screen
        const width = ctx.canvas.width;
        const height = ctx.canvas.height;
        
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, width, height);
        
        ctx.fillStyle = '#fff';
        ctx.font = '30px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('Gameplay Area', width / 2, height / 2);
    }
});

SceneManager.addScene('end', {
    init: () => {
        console.log('End scene initialized');
    },
    
    update: (deltaTime) => {
        // End scene logic
    },
    
    draw: (ctx) => {
        // Draw end screen
        const width = ctx.canvas.width;
        const height = ctx.canvas.height;
        
        ctx.fillStyle = '#2c3e50';
        ctx.fillRect(0, 0, width, height);
        
        ctx.fillStyle = '#2ecc71';
        ctx.font = '50px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('Game Complete!', width / 2, height / 2);
    }
});

// Export for browser usage
window.CharacterLevels = CharacterLevels;
window.SceneManager = SceneManager;
