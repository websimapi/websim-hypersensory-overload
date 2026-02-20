export const tunnelVertexShader = `
    varying vec2 vUv;
    varying vec3 vPos;
    varying float vDist;
    
    uniform float time;
    uniform float speed;
    
    void main() {
        vUv = uv;
        vPos = position;
        
        // Add some vertex wobbling based on speed - INTENSIFIED
        vec3 pos = position;
        float wobbleX = sin(pos.z * 0.2 + time * 10.0) * speed * 2.0;
        float wobbleY = cos(pos.z * 0.3 + time * 8.0) * speed * 2.0;
        pos.x += wobbleX;
        pos.y += wobbleY;
        
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        vDist = -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
    }
`;

export const tunnelFragmentShader = `
    uniform sampler2D map;
    uniform float time;
    uniform float speed;
    uniform vec3 colorA;
    uniform vec3 colorB;
    
    varying vec2 vUv;
    varying float vDist;

    void main() {
        // Scroll UVs faster with speed
        vec2 uv = vUv;
        uv.x += time * 0.1; // Rotate tube
        uv.y += time * speed * 2.0; // Move forward appearance (texture scrolling)
        
        vec4 texColor = texture2D(map, uv);
        
        // Color pulsing
        vec3 pulse = mix(colorA, colorB, sin(time * 5.0 + vDist * 0.1) * 0.5 + 0.5);
        
        // Chromatic aberration effect simulated by shifting channels slightly - INTENSIFIED
        float shift = speed * 0.05 + sin(time * 20.0) * 0.005;
        float r = texture2D(map, uv + vec2(shift, 0.0)).r;
        float g = texture2D(map, uv).g;
        float b = texture2D(map, uv - vec2(shift, 0.0)).b;
        
        vec3 finalColor = vec3(r, g, b) * pulse;
        
        // Fog/Depth fade
        float fogFactor = smoothstep(50.0, 300.0, vDist);
        finalColor = mix(finalColor, vec3(0.0), fogFactor);
        
        gl_FragColor = vec4(finalColor, 1.0);
    }
`;