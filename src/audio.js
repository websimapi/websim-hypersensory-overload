export class AudioManager {
    constructor() {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.musicNode = null;
        this.engineNode = null;
        this.engineGain = null;
        this.isSetup = false;
        
        this.buffers = {};
    }

    async loadAssets() {
        if (this.isSetup) return;
        
        try {
            await this.loadBuffer('music', 'music_fast.mp3');
            await this.loadBuffer('engine', 'sfx_engine.mp3');
            await this.loadBuffer('crash', 'sfx_crash.mp3');
            this.isSetup = true;
        } catch (e) {
            console.error("Audio load failed", e);
        }
    }

    async loadBuffer(name, url) {
        const response = await fetch(url);
        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await this.ctx.decodeAudioData(arrayBuffer);
        this.buffers[name] = audioBuffer;
    }

    startMusic() {
        if (!this.buffers.music) return;
        this.musicNode = this.ctx.createBufferSource();
        this.musicNode.buffer = this.buffers.music;
        this.musicNode.loop = true;
        
        const gain = this.ctx.createGain();
        gain.gain.value = 0.6;
        
        this.musicNode.connect(gain);
        gain.connect(this.ctx.destination);
        this.musicNode.start();
    }

    startEngine() {
        if (!this.buffers.engine) return;
        this.engineNode = this.ctx.createBufferSource();
        this.engineNode.buffer = this.buffers.engine;
        this.engineNode.loop = true;
        
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0.2;
        
        this.engineNode.connect(this.engineGain);
        this.engineGain.connect(this.ctx.destination);
        this.engineNode.start();
    }
    
    updateEnginePitch(speedRatio) {
        if (this.engineNode) {
            // Pitch up as we go faster
            this.engineNode.playbackRate.value = 0.5 + speedRatio * 1.5;
            this.engineGain.gain.value = 0.2 + speedRatio * 0.2;
        }
    }

    playCrash() {
        if (!this.buffers.crash) return;
        const source = this.ctx.createBufferSource();
        source.buffer = this.buffers.crash;
        source.connect(this.ctx.destination);
        source.start();
    }

    resume() {
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }
}