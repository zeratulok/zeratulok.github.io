// CSIGA Main Game Logic

// Game initialization
function initGame() {
    const startBtn = document.getElementById('start-btn');
    const backBtn = document.getElementById('back-to-intro');
    const restartBtn = document.getElementById('restart-btn');
    const continueBtn = document.getElementById('continue-btn');
    const difficultyButtons = document.querySelectorAll('.difficulty-btn');
    
    if (startBtn) {
        startBtn.addEventListener('click', () => {
            document.getElementById('intro-screen').classList.remove('active');
            document.getElementById('difficulty-screen').classList.add('active');
        });
    }
    
    if (backBtn) {
        backBtn.addEventListener('click', () => {
            document.getElementById('difficulty-screen').classList.remove('active');
            document.getElementById('intro-screen').classList.add('active');
        });
    }
    
    if (restartBtn) {
        restartBtn.addEventListener('click', () => {
            gameEngine.restartGame();
        });
    }
    
    if (continueBtn) {
        continueBtn.addEventListener('click', () => {
            document.getElementById('mission-screen').classList.remove('active');
            
            // Check if all characters are completed
            const characters = ['adriano', 'pali', 'attis', 'gyurka', 'miki', 'sanyi'];
            const allCompleted = characters.every(char => gameEngine.missionsCompleted.includes(char));
            
            if (allCompleted) {
                // All characters completed, go to end game
                gameEngine.checkEndGame();
            } else {
                // Find next uncompleted character
                let nextCharacter = null;
                
                for (const char of characters) {
                    if (!gameEngine.missionsCompleted.includes(char)) {
                        nextCharacter = char;
                        break;
                    }
                }
                
                if (nextCharacter) {
                    gameEngine.loadCharacter(nextCharacter);
                    gameEngine.gameState = 'playing';
                }
            }
        });
    }
    
    // Difficulty selection
    difficultyButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const difficulty = btn.dataset.difficulty;
            document.getElementById('difficulty-screen').classList.remove('active');
            document.getElementById('game-screen').classList.add('active');
            gameEngine.startGame(difficulty);
            
            // Initialize character tabs
            gameEngine.updateCharacterTabs();
        });
    });
    
    // Show intro screen initially
    document.getElementById('intro-screen').classList.add('active');
}

// End Game Sequence
const EndGameSequence = {
    sequenceIndex: 0,
    characters: ['adriano', 'pali', 'attis', 'gyurka', 'miki', 'sanyi'],
    characterPositions: {},
    
    show: () => {
        const trabantCanvas = document.getElementById('trabant-canvas');
        if (!trabantCanvas) return;
        
        const ctx = trabantCanvas.getContext('2d');
        EndGameSequence.sequenceIndex = 0;
        
        // Draw initial scene
        EndGameSequence.drawScene(ctx);
        
        // Start character arrival animation
        EndGameSequence.arriveCharacter();
    },
    
    drawScene: (ctx) => {
        const width = ctx.canvas.width;
        const height = ctx.canvas.height;
        
        // Draw pub exterior background
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, '#1a237e');
        gradient.addColorStop(1, '#0d47a1');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
        
        // Draw pub building
        ctx.fillStyle = '#795548';
        ctx.fillRect(width / 2 - 150, 200, 300, 250);
        
        // Draw roof
        ctx.fillStyle = '#8d6e63';
        ctx.beginPath();
        ctx.moveTo(width / 2 - 170, 200);
        ctx.lineTo(width / 2, 100);
        ctx.lineTo(width / 2 + 170, 200);
        ctx.fill();
        
        // Draw sign
        ctx.fillStyle = '#ffeb3b';
        ctx.fillRect(width / 2 - 60, 140, 120, 40);
        ctx.fillStyle = '#000';
        ctx.font = '20px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('TRABANT', width / 2, 168);
        
        // Draw door
        ctx.fillStyle = '#3e2723';
        ctx.fillRect(width / 2 - 30, 350, 60, 70);
        
        // Draw ground
        ctx.fillStyle = '#5d4037';
        ctx.fillRect(0, 450, width, height - 450);
        
        // Draw stars
        ctx.fillStyle = '#fff';
        for (let i = 0; i < 50; i++) {
            const x = Math.random() * width;
            const y = Math.random() * 200;
            ctx.beginPath();
            ctx.arc(x, y, Math.random() * 2 + 1, 0, Math.PI * 2);
            ctx.fill();
        }
        
        // Draw characters (initially all on the left)
        ctx.fillStyle = '#fff';
        ctx.font = '30px Arial';
        
        EndGameSequence.characters.forEach((char, index) => {
            const x = -100 + index * 80;
            const y = 400;
            EndGameSequence.characterPositions[char] = { x, y };
            
            ctx.fillText('👤', x, y);
            ctx.font = '14px Arial';
            const name = char.charAt(0).toUpperCase() + char.slice(1);
            ctx.fillText(name, x + 15, y + 20);
            ctx.font = '30px Arial';
        });
        
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fff';
        ctx.font = '24px Arial';
        ctx.fillText('Welcome to Trabant Pub!', width / 2, 550);
    },
    
    arriveCharacter: () => {
        const trabantCanvas = document.getElementById('trabant-canvas');
        if (!trabantCanvas) return;
        
        const ctx = trabantCanvas.getContext('2d');
        let completedCount = 0;
        
        const animate = () => {
            if (completedCount >= 6) {
                // Draw party scene
                EndGameSequence.drawPartyScene(ctx);
                return;
            }
            
            const char = EndGameSequence.characters[EndGameSequence.sequenceIndex];
            const pos = EndGameSequence.characterPositions[char];
            
            if (pos.x < 350) { // Move towards pub
                pos.x += 1;
                ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
                EndGameSequence.drawScene(ctx);
                completedCount++;
            }
            
            requestAnimationFrame(animate);
        };
        
        animate();
    },
    
    drawPartyScene: (ctx) => {
        const width = ctx.canvas.width;
        const height = ctx.canvas.height;
        
        // Draw interior background
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, '#2c1e10');
        gradient.addColorStop(1, '#1a0f07');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
        
        // Draw table
        ctx.fillStyle = '#5d4037';
        ctx.fillRect(width / 2 - 150, 300, 300, 150);
        
        // Draw chairs
        ctx.fillStyle = '#3e2723';
        for (let i = 0; i < 6; i++) {
            const x = width / 2 - 150 + i * 50;
            ctx.fillRect(x - 20, 280, 40, 20);
        }
        
        // Draw characters around table
        ctx.fillStyle = '#fff';
        ctx.font = '30px Arial';
        ctx.textAlign = 'center';
        
        const positions = [
            { x: 200, y: 320 }, { x: 300, y: 300 }, { x: 400, y: 300 },
            { x: 500, y: 300 }, { x: 600, y: 300 }, { x: 700, y: 320 }
        ];
        
        const names = ['Adriano', 'Pali', 'Attis', 'Gyurka', 'Miki', 'Sanyi'];
        
        names.forEach((name, index) => {
            const char = EndGameSequence.characters[index];
            ctx.fillText('👤', positions[index].x, positions[index].y);
            ctx.font = '16px Arial';
            ctx.fillText(name, positions[index].x, positions[index].y + 20);
            ctx.font = '30px Arial';
        });
        
        // Draw drinks (Jägermeister bottles)
        ctx.fillStyle = '#8b0000';
        for (let i = 0; i < 6; i++) {
            const x = 250 + i * 60;
            ctx.fillRect(x, 350, 20, 40);
            ctx.fillStyle = '#fff';
            ctx.font = '10px Arial';
            ctx.fillText('Jäger', x + 1, 370);
            ctx.fillStyle = '#8b0000';
        }
        
        // Draw women in background
        ctx.fillStyle = '#e91e63';
        for (let i = 0; i < 4; i++) {
            const x = 50 + i * 150;
            const y = 200 + Math.random() * 50;
            ctx.font = '25px Arial';
            ctx.fillText('💃', x, y);
        }
        
        // Draw message
        ctx.fillStyle = '#f1c40f';
        ctx.font = '32px Arial';
        ctx.fillText('Congratulations!', width / 2, 500);
        ctx.font = '24px Arial';
        ctx.fillText('You completed the game!', width / 2, 540);
        
        // Add restart button
        const restartBtn = document.getElementById('restart-btn');
        if (restartBtn) {
            restartBtn.style.display = 'block';
        }
    },
    
    reset: () => {
        EndGameSequence.sequenceIndex = 0;
        EndGameSequence.characterPositions = {};
    }
};

// Initialize game when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    initGame();
});

// Global game reference
window.gameEngine = null;
window.EndGameSequence = EndGameSequence;
