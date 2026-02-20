import * as THREE from 'three';
import nipplejs from 'nipplejs';
import { AudioManager } from './audio.js';
import { Tunnel } from './tunnel.js';

class Game {
    constructor() {
        this.container = document.getElementById('game-container');
        this.width = window.innerWidth;
        this.height = window.innerHeight;

        // Scene Setup
        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.FogExp2(0x000000, 0.03);

        this.camera = new THREE.PerspectiveCamera(90, this.width / this.height, 0.1, 1000);
        
        this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        this.renderer.setSize(this.width, this.height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.container.appendChild(this.renderer.domElement);

        // Managers
        this.audio = new AudioManager();
        this.tunnel = new Tunnel(this.scene);
        this.clock = new THREE.Clock();

        // Game State
        this.isPlaying = false;
        this.speed = 0; // 0 to 1 ratio
        this.baseSpeed = 30;
        this.maxSpeed = 120;
        this.score = 0;
        this.distanceTraveled = 0;
        
        // Player Position (Local in tube)
        this.playerPos = new THREE.Vector2(0, 0); // X, Y offset from center
        this.playerVelocity = new THREE.Vector2(0, 0);
        this.tubeRadius = 4; // Should match tunnel radius

        // UI Elements
        this.ui = {
            score: document.getElementById('score'),
            speed: document.getElementById('speed'),
            startScreen: document.getElementById('start-screen'),
            startBtn: document.getElementById('start-btn'),
            overlay: document.getElementById('overlay'),
            controls: document.getElementById('controls-zone')
        };

        // Inputs
        this.keys = { w: false, a: false, s: false, d: false, ArrowUp: false, ArrowLeft: false, ArrowDown: false, ArrowRight: false };
        this.joystickVector = { x: 0, y: 0 };

        if (document.readyState === 'complete') {
            this.init();
        } else {
            window.addEventListener('load', () => this.init());
        }
    }

    init() {
        this.ui.controls = document.getElementById('controls-zone');
        this.setupInputs();
        this.setupEvents();
        
        // Initial load
        this.audio.loadAssets();
        
        // Animation Loop
        this.renderer.setAnimationLoop(this.render.bind(this));
    }

    setupInputs() {
        // Keyboard
        window.addEventListener('keydown', (e) => this.keys[e.key] = true);
        window.addEventListener('keyup', (e) => this.keys[e.key] = false);

        // Joystick (Mobile)
        const manager = nipplejs.create({
            zone: this.ui.controls,
            mode: 'dynamic',
            color: 'cyan'
        });

        manager.on('move', (evt, data) => {
            if (data.vector) {
                this.joystickVector.x = data.vector.x;
                this.joystickVector.y = data.vector.y; // NippleJS Y is up-positive
            }
        });

        manager.on('end', () => {
            this.joystickVector.x = 0;
            this.joystickVector.y = 0;
        });
    }

    setupEvents() {
        this.ui.startBtn.addEventListener('click', () => this.startGame());
        window.addEventListener('resize', () => this.handleResize());
    }

    startGame() {
        this.ui.startScreen.style.display = 'none';
        this.isPlaying = true;
        this.score = 0;
        this.distanceTraveled = 0;
        this.speed = 0.1;
        this.playerPos.set(0, 0);
        
        this.audio.resume();
        this.audio.startMusic();
        this.audio.startEngine();
        
        // Reset tunnel if needed or init
        this.tunnel.reset();
    }

    handleResize() {
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        this.camera.aspect = this.width / this.height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(this.width, this.height);
    }

    updatePlayerPhysics(dt) {
        // Input aggregation
        let dx = this.joystickVector.x;
        let dy = this.joystickVector.y;

        if (this.keys['w'] || this.keys['ArrowUp']) dy += 1;
        if (this.keys['s'] || this.keys['ArrowDown']) dy -= 1;
        if (this.keys['a'] || this.keys['ArrowLeft']) dx -= 1;
        if (this.keys['d'] || this.keys['ArrowRight']) dx += 1;

        // Clamp input
        dx = Math.max(-1, Math.min(1, dx));
        dy = Math.max(-1, Math.min(1, dy));

        // Acceleration
        const sensitivity = 50 * dt;
        const damping = 5.0 * dt;
        
        this.playerVelocity.x += dx * sensitivity;
        this.playerVelocity.y += dy * sensitivity;
        
        // Damping
        this.playerVelocity.x -= this.playerVelocity.x * damping;
        this.playerVelocity.y -= this.playerVelocity.y * damping;

        // Apply
        this.playerPos.x += this.playerVelocity.x * dt;
        this.playerPos.y += this.playerVelocity.y * dt;

        // Boundary constraint (Circle)
        const dist = this.playerPos.length();
        const limit = this.tubeRadius - 1.0; // Stay away from walls
        if (dist > limit) {
            this.playerPos.multiplyScalar(limit / dist);
            
            // Manual reflection (Vector2 does not support reflect)
            const normal = this.playerPos.clone().normalize().negate();
            const v = this.playerVelocity;
            const dot = v.dot(normal);
            v.sub(normal.multiplyScalar(2 * dot));
            
            this.playerVelocity.multiplyScalar(0.5); // Bounce energy loss
        }
    }

    checkCollisions() {
        const collisionRadius = 0.5;
        // Check against obstacles in the tunnel
        // The tunnel class manages obstacles relative to the path
        // We pass our current path progress and local offset
        
        const hit = this.tunnel.checkCollision(this.distanceTraveled, this.playerPos, collisionRadius);
        
        if (hit) {
            this.handleCrash();
        }
    }

    handleCrash() {
        this.audio.playCrash();
        
        // Screen shake / Red flash
        this.ui.overlay.style.opacity = 0.8;
        setTimeout(() => { this.ui.overlay.style.opacity = 0; }, 200);

        // Speed penalty
        this.speed *= 0.5;
        if (this.speed < 0.1) this.speed = 0.1;
    }

    render() {
        const dt = Math.min(this.clock.getDelta(), 0.1);

        if (this.isPlaying) {
            // Increase speed over time
            if (this.speed < 1.0) {
                this.speed += dt * 0.01;
            }

            const currentMoveSpeed = this.baseSpeed + (this.maxSpeed - this.baseSpeed) * this.speed;
            
            this.updatePlayerPhysics(dt);
            
            // Advance along the tunnel
            this.distanceTraveled += currentMoveSpeed * dt;
            
            // Update Tunnel (Generate new segments, update uniforms)
            this.tunnel.update(this.distanceTraveled, this.speed, dt);
            
            // Update Camera Position based on Tunnel Path + Player Local Offset
            const lookAhead = 20;
            const cameraState = this.tunnel.getCameraState(this.distanceTraveled, this.playerPos, lookAhead);
            
            this.camera.position.copy(cameraState.position);
            this.camera.lookAt(cameraState.target);
            // Apply roll based on input for "Space Ship" feel
            this.camera.rotation.z += -this.playerVelocity.x * 0.05;

            // Collision
            this.checkCollisions();

            // Audio
            this.audio.updateEnginePitch(this.speed);

            // Score
            this.score += currentMoveSpeed * dt;
            this.ui.score.innerText = Math.floor(this.score);
            this.ui.speed.innerText = Math.floor(this.speed * 100);
        }

        this.renderer.render(this.scene, this.camera);
    }
}

new Game();