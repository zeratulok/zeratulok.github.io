// Common utilities for CSIGA

// Utility functions
const Utils = {
    randomRange: (min, max) => Math.random() * (max - min) + min,
    
    randomInt: (min, max) => Math.floor(Math.random() * (max - min + 1)) + min,
    
    randomColor: () => `#${Math.floor(Math.random()*16777215).toString(16)}`,
    
    clamp: (value, min, max) => Math.min(Math.max(value, min), max),
    
    lerp: (start, end, t) => start * (1 - t) + end * t,
    
    distance: (x1, y1, x2, y2) => Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2)),
    
    now: () => Date.now(),
    
    randomArrayItem: (array) => array[Math.floor(Math.random() * array.length)],
    
    randomChoice: (obj) => {
        const keys = Object.keys(obj);
        return obj[keys[Math.floor(Math.random() * keys.length)]];
    }
};

// Animation utilities
const Animation = {
    frameId: null,
    lastTime: 0,
    animations: new Map(),
    
    register: (id, updateFn, drawFn) => {
        Animation.animations.set(id, { updateFn, drawFn, active: true });
    },
    
    update: (timestamp) => {
        const deltaTime = (timestamp - Animation.lastTime) / 1000;
        Animation.lastTime = timestamp;
        
        Animation.animations.forEach((anim, id) => {
            if (anim.active && anim.updateFn) {
                anim.updateFn(deltaTime);
            }
        });
    },
    
    draw: (ctx) => {
        Animation.animations.forEach((anim, id) => {
            if (anim.active && anim.drawFn) {
                anim.drawFn(ctx);
            }
        });
    },
    
    stop: (id) => {
        const anim = Animation.animations.get(id);
        if (anim) anim.active = false;
    },
    
    start: (id) => {
        const anim = Animation.animations.get(id);
        if (anim) anim.active = true;
    },
    
    clear: () => {
        Animation.animations.clear();
    }
};

// Game state management
const GameState = {
    states: {
        INTRO: 'intro',
        MENU: 'menu',
        PLAYING: 'playing',
        PAUSED: 'paused',
        MISSION: 'mission',
        END: 'end'
    },
    
    currentState: 'intro',
    
    switchState: (newState) => {
        GameState.currentState = newState;
        
        // Hide all screens
        document.querySelectorAll('.screen').forEach(screen => {
            screen.classList.remove('active');
        });
        
        // Show appropriate screen
        switch (newState) {
            case GameState.states.INTRO:
                document.getElementById('intro-screen').classList.add('active');
                break;
            case GameState.states.PLAYING:
                document.getElementById('game-screen').classList.add('active');
                break;
            case GameState.states.MISSION:
                document.getElementById('mission-screen').classList.add('active');
                break;
            case GameState.states.END:
                document.getElementById('end-screen').classList.add('active');
                break;
        }
    },
    
    isPlaying: () => GameState.currentState === GameState.states.PLAYING,
    
    isPaused: () => GameState.currentState === GameState.states.PAUSED,
    
    isEnd: () => GameState.currentState === GameState.states.END
};

// Input handling
const Input = {
    keys: {},
    touch: { x: 0, y: 0, active: false },
    mouse: { x: 0, y: 0, clicked: false },
    
    init: () => {
        // Keyboard events
        window.addEventListener('keydown', (e) => {
            Input.keys[e.code] = true;
        });
        
        window.addEventListener('keyup', (e) => {
            Input.keys[e.code] = false;
        });
        
        // Mouse events
        window.addEventListener('mousemove', (e) => {
            Input.mouse.x = e.clientX;
            Input.mouse.y = e.clientY;
        });
        
        window.addEventListener('mousedown', () => {
            Input.mouse.clicked = true;
        });
        
        window.addEventListener('mouseup', () => {
            Input.mouse.clicked = false;
        });
        
        // Touch events
        window.addEventListener('touchstart', (e) => {
            e.preventDefault();
            Input.touch.active = true;
            Input.touch.x = e.touches[0].clientX;
            Input.touch.y = e.touches[0].clientY;
        });
        
        window.addEventListener('touchmove', (e) => {
            e.preventDefault();
            Input.touch.x = e.touches[0].clientX;
            Input.touch.y = e.touches[0].clientY;
        });
        
        window.addEventListener('touchend', () => {
            Input.touch.active = false;
        });
    },
    
    isKeyDown: (key) => Input.keys[key],
    
    isKeyUp: (key) => !Input.keys[key],
    
    getTouchDelta: () => {
        if (!Input.touch.active) return { x: 0, y: 0 };
        return { x: 0, y: 0 }; // Would implement swipe detection here
    },
    
    clearKeys: () => {
        Input.keys = {};
    }
};

// Audio system
const Audio = {
    context: null,
    sounds: {},
    
    init: () => {
        if (!Audio.context) {
            Audio.context = new (window.AudioContext || window.webkitAudioContext)();
        }
    },
    
    playTone: (frequency, type = 'sine', duration = 0.1) => {
        if (!Audio.context) Audio.init();
        
        const osc = Audio.context.createOscillator();
        const gain = Audio.context.createGain();
        
        osc.type = type;
        osc.frequency.setValueAtTime(frequency, Audio.context.currentTime);
        
        gain.gain.setValueAtTime(0.1, Audio.context.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, Audio.context.currentTime + duration);
        
        osc.connect(gain);
        gain.connect(Audio.context.destination);
        
        osc.start();
        osc.stop(Audio.context.currentTime + duration);
    },
    
    playJump: () => Audio.playTone(400, 'sine', 0.2),
    
    playShoot: () => Audio.playTone(600, 'square', 0.1),
    
    playHit: () => Audio.playTone(150, 'sawtooth', 0.3),
    
    playComplete: () => {
        Audio.playTone(440, 'sine', 0.1);
        setTimeout(() => Audio.playTone(554, 'sine', 0.1), 100);
        setTimeout(() => Audio.playTone(659, 'sine', 0.2), 200);
    },
    
    playCompleteAll: () => {
        Audio.playTone(440, 'sine', 0.1);
        setTimeout(() => Audio.playTone(554, 'sine', 0.1), 100);
        setTimeout(() => Audio.playTone(659, 'sine', 0.1), 200);
        setTimeout(() => Audio.playTone(880, 'sine', 0.1), 300);
        setTimeout(() => Audio.playTone(659, 'sine', 0.4), 400);
    }
};

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    Input.init();
    Audio.init();
});

// Export for browser usage
window.Utils = Utils;
window.Animation = Animation;
window.GameState = GameState;
window.Input = Input;
window.Audio = Audio;
