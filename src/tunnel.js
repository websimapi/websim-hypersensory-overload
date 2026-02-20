import * as THREE from 'three';
import { tunnelVertexShader, tunnelFragmentShader } from './shaders.js';

export class Tunnel {
    constructor(scene) {
        this.scene = scene;
        this.segments = [];
        this.obstacles = [];
        
        this.segmentLength = 50;
        this.radius = 4;
        this.segmentsToKeep = 6;
        
        // Textures
        const textureLoader = new THREE.TextureLoader();
        this.wallTexture = textureLoader.load('wall_pattern.png');
        this.wallTexture.wrapS = THREE.RepeatWrapping;
        this.wallTexture.wrapT = THREE.RepeatWrapping;
        
        this.obstacleTexture = textureLoader.load('obstacle_texture.png');
        
        // Material
        this.material = new THREE.ShaderMaterial({
            uniforms: {
                map: { value: this.wallTexture },
                time: { value: 0 },
                speed: { value: 0 },
                colorA: { value: new THREE.Color(0xff00ff) },
                colorB: { value: new THREE.Color(0x00ffff) }
            },
            vertexShader: tunnelVertexShader,
            fragmentShader: tunnelFragmentShader,
            side: THREE.BackSide,
            transparent: true
        });

        // Obstacle Geometry
        this.obstacleGeo = new THREE.OctahedronGeometry(1.0);
        this.obstacleMat = new THREE.MeshStandardMaterial({
            map: this.obstacleTexture,
            color: 0xffaa00,
            roughness: 0.4,
            metalness: 0.8
        });
        
        // Lighting for obstacles (attached to scene)
        const ambient = new THREE.AmbientLight(0x404040, 2);
        this.scene.add(ambient);
        const pointLight = new THREE.PointLight(0xffffff, 1, 50);
        this.scene.add(pointLight);
        this.light = pointLight; // We will move this with camera

        this.reset();
    }

    reset() {
        // Clear existing
        this.segments.forEach(s => this.scene.remove(s.mesh));
        this.obstacles.forEach(o => this.scene.remove(o.mesh));
        this.segments = [];
        this.obstacles = [];
        
        // Start straight
        let startPoint = new THREE.Vector3(0, 0, 0);
        let direction = new THREE.Vector3(0, 0, -1);
        
        // Init first few segments
        for (let i = 0; i < this.segmentsToKeep; i++) {
            this.addSegment(startPoint, direction, i === 0);
            // Get end of last segment to start next
            const lastSeg = this.segments[this.segments.length - 1];
            startPoint = lastSeg.endPoint;
            direction = lastSeg.endDir;
        }
    }

    addSegment(startPos, startDir, isStart) {
        // Generate random curve control points
        const points = [startPos];
        let currentPos = startPos.clone();
        let currentDir = startDir.clone();
        
        // Length of this segment
        const length = this.segmentLength;
        const pointCount = 5;
        const step = length / pointCount;

        for (let i = 0; i < pointCount; i++) {
            // Random turn
            // The further we go, the crazier the turns can be?
            // Keep it somewhat smooth so we don't kink
            const turnFactor = 0.3; 
            const turn = new THREE.Vector3(
                (Math.random() - 0.5) * turnFactor * step,
                (Math.random() - 0.5) * turnFactor * step,
                0
            );
            
            // Add forward motion
            currentDir.add(turn).normalize();
            const nextPos = currentPos.clone().add(currentDir.clone().multiplyScalar(step));
            
            points.push(nextPos);
            currentPos = nextPos;
        }

        const curve = new THREE.CatmullRomCurve3(points);
        
        // Geometry
        const tubeGeo = new THREE.TubeGeometry(curve, 20, this.radius, 8, false);
        const mesh = new THREE.Mesh(tubeGeo, this.material);
        
        this.scene.add(mesh);
        
        const segment = {
            mesh: mesh,
            curve: curve,
            startDist: this.segments.length > 0 ? this.segments[this.segments.length-1].endDist : 0,
            endDist: (this.segments.length > 0 ? this.segments[this.segments.length-1].endDist : 0) + curve.getLength(),
            endPoint: currentPos,
            endDir: currentDir
        };
        
        this.segments.push(segment);

        // Add Obstacles if not the very first safe zone
        if (!isStart) {
            this.addObstaclesForSegment(segment);
        }
    }

    addObstaclesForSegment(segment) {
        const count = Math.floor(Math.random() * 3) + 1; // 1 to 3 obstacles per segment
        
        for(let i=0; i<count; i++) {
            const t = Math.random(); // Position along curve
            const point = segment.curve.getPointAt(t);
            const tangent = segment.curve.getTangentAt(t);
            const normal = new THREE.Vector3(0,1,0).applyAxisAngle(tangent, Math.random() * Math.PI * 2);
            
            // Offset from center
            const offset = normal.multiplyScalar(Math.random() * (this.radius - 1));
            const pos = point.clone().add(offset);
            
            const mesh = new THREE.Mesh(this.obstacleGeo, this.obstacleMat);
            mesh.position.copy(pos);
            mesh.rotation.set(Math.random()*Math.PI, Math.random()*Math.PI, Math.random()*Math.PI);
            
            this.scene.add(mesh);
            
            this.obstacles.push({
                mesh: mesh,
                distance: segment.startDist + (segment.endDist - segment.startDist) * t,
                position: pos
            });
        }
    }

    update(playerDist, speed, dt) {
        // Uniforms
        this.material.uniforms.time.value += dt;
        this.material.uniforms.speed.value = speed;

        // Cleanup old segments
        if (this.segments.length > 0 && playerDist > this.segments[1].startDist) {
            const oldSeg = this.segments.shift();
            this.scene.remove(oldSeg.mesh);
            oldSeg.mesh.geometry.dispose();
            
            // Add new segment
            const lastSeg = this.segments[this.segments.length - 1];
            this.addSegment(lastSeg.endPoint, lastSeg.endDir, false);
        }

        // Cleanup old obstacles
        this.obstacles = this.obstacles.filter(obs => {
            if (obs.distance < playerDist - 20) {
                this.scene.remove(obs.mesh);
                return false;
            }
            return true;
        });
        
        // Rotate obstacles
        this.obstacles.forEach(obs => {
            obs.mesh.rotation.x += dt;
            obs.mesh.rotation.y += dt * 0.5;
        });
    }

    getCameraState(distance, playerOffset, lookAhead) {
        // Find segment containing distance
        let currentSeg = this.segments.find(s => distance >= s.startDist && distance < s.endDist);
        if (!currentSeg) currentSeg = this.segments[0];

        // Find segment for lookAt
        const targetDist = distance + lookAhead;
        let targetSeg = this.segments.find(s => targetDist >= s.startDist && targetDist < s.endDist);
        if (!targetSeg) targetSeg = this.segments[this.segments.length - 1];

        // Get Points
        const t1 = Math.max(0, Math.min(1, (distance - currentSeg.startDist) / (currentSeg.endDist - currentSeg.startDist)));
        const p1 = currentSeg.curve.getPointAt(t1);
        const tangent1 = currentSeg.curve.getTangentAt(t1);

        const t2 = Math.max(0, Math.min(1, (targetDist - targetSeg.startDist) / (targetSeg.endDist - targetSeg.startDist)));
        const p2 = targetSeg.curve.getPointAt(t2);

        // Apply Player Offset to p1
        // Need a basis. Tangent is Z. We need X and Y.
        // Simple stable up vector trick
        const up = new THREE.Vector3(0, 1, 0);
        let right = new THREE.Vector3().crossVectors(up, tangent1).normalize();
        if (right.lengthSq() < 0.1) right = new THREE.Vector3(1, 0, 0); // Handle vertical case
        const realUp = new THREE.Vector3().crossVectors(tangent1, right).normalize();

        const offsetVec = right.clone().multiplyScalar(playerOffset.x)
            .add(realUp.clone().multiplyScalar(playerOffset.y));
            
        const finalPos = p1.clone().add(offsetVec);

        // Update light position to follow player
        if (this.light) this.light.position.copy(finalPos);

        return {
            position: finalPos,
            target: p2
        };
    }

    checkCollision(playerDist, playerOffset, playerRadius) {
        // Only check obstacles nearby
        // We approximate the player's 3D position logic here simplified
        // Or better: check distance of player 3D pos to obstacle 3D pos
        // But we need the calculated 3D pos from getCameraState which is called in Render.
        // Let's re-calculate efficiently or pass it in? 
        // Re-calculating for simplicity of interface:
        
        const state = this.getCameraState(playerDist, playerOffset, 1);
        const playerPos = state.position;

        for (const obs of this.obstacles) {
            // Rough optimization
            if (Math.abs(obs.distance - playerDist) > 10) continue;
            
            const distSq = playerPos.distanceToSquared(obs.position);
            // Obstacle radius approx 1.0, player 0.5
            if (distSq < (1.0 + playerRadius) * (1.0 + playerRadius)) {
                return true;
            }
        }
        return false;
    }
}