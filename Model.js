'use strict';

/*
 * Variant 10 — Astroidal Helicoid
 * (Encyclopedia of Analytical Surfaces, ch. 7 "Helical Surfaces", p. 246).
 *
 *   x(u,v) = [a + x0(v)·cosθ + y0(v)·sinθ] · cos u
 *   y(u,v) = [a + x0(v)·cosθ + y0(v)·sinθ] · sin u
 *   z(u,v) = b·u − x0(v)·sinθ + y0(v)·cosθ
 *
 *   x0(v) = c·cos³v,  y0(v) = c·sin³v   — astroid in the local plane
 *
 * a — distance from the helical axis to the astroid centre,
 * b — helix parameter (pitch H = 2πb),
 * c — astroid size (radius of the rolling circle that forms it),
 * θ — angle between local axis y0 and the helical axis.
 *
 * Wireframe = two families of polylines:
 *   U polylines: v = const, u runs over [uMin, uMax] — helices;
 *   V polylines: u = const, v runs over [0, 2π]     — astroids.
 */

const AstroidalHelicoid = {
    a: 1.5,
    b: 0.4,
    c: 1.0,
    theta: Math.PI / 4,

    uMin: 0,
    uMax: 4 * Math.PI,      // two full turns of the helix
    vMin: 0,
    vMax: 2 * Math.PI,      // full astroid

    point(u, v) {
        const cosV = Math.cos(v);
        const sinV = Math.sin(v);
        const x0 = this.c * cosV * cosV * cosV;
        const y0 = this.c * sinV * sinV * sinV;

        const cosT = Math.cos(this.theta);
        const sinT = Math.sin(this.theta);

        const r = this.a + x0 * cosT + y0 * sinT;

        return [
            r * Math.cos(u),
            r * Math.sin(u),
            this.b * u - x0 * sinT + y0 * cosT
        ];
    }
};


/*
 * Model keeps every vertex of the wireframe in ONE vertex buffer.
 *
 *   vertices: [ U0 | U1 | ... | U(nU-1) | V0 | V1 | ... | V(nV-1) ]
 *             each polyline is a contiguous run of (x,y,z) triples
 *
 *   uLines / vLines: arrays of { offset, count } — where each polyline
 *   starts in the buffer (in vertices, not floats) and how many vertices
 *   it has. Draw() issues one gl.drawArrays(gl.LINE_STRIP, offset, count)
 *   per polyline, so neighbouring polylines are never joined.
 */
function Model(name, gl) {
    this.name = name;
    this.gl = gl;
    this.iVertexBuffer = gl.createBuffer();
    this.uLines = [];
    this.vLines = [];

    // surface    — object with point(u,v) and uMin/uMax/vMin/vMax
    // uLineCount — number of U polylines (distinct v values)
    // vLineCount — number of V polylines (distinct u values)
    // uSteps     — vertices per U polyline minus one
    // vSteps     — vertices per V polyline minus one
    this.CreateSurfaceData = function(surface, uLineCount, vLineCount, uSteps, vSteps) {
        const vertices = [];
        this.uLines = [];
        this.vLines = [];

        const lerp = (min, max, t) => min + (max - min) * t;

        // U polylines: fix v, walk along u.
        for (let i = 0; i < uLineCount; i++) {
            // v-range is closed (0..2π), so skip the duplicate last line.
            const v = lerp(surface.vMin, surface.vMax, i / uLineCount);
            const line = { offset: vertices.length / 3, count: uSteps + 1 };
            for (let j = 0; j <= uSteps; j++) {
                const u = lerp(surface.uMin, surface.uMax, j / uSteps);
                vertices.push(...surface.point(u, v));
            }
            this.uLines.push(line);
        }

        // V polylines: fix u, walk along v.
        for (let i = 0; i < vLineCount; i++) {
            const u = lerp(surface.uMin, surface.uMax, i / (vLineCount - 1));
            const line = { offset: vertices.length / 3, count: vSteps + 1 };
            for (let j = 0; j <= vSteps; j++) {
                const v = lerp(surface.vMin, surface.vMax, j / vSteps);
                vertices.push(...surface.point(u, v));
            }
            this.vLines.push(line);
        }

        return vertices;
    }

    // Moves the model to the origin and scales it into a sphere of the given
    // radius, so that it fits between the near (8) and far (12) planes.
    this.Normalize = function(vertices, radius) {
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < vertices.length; i += 3) {
            for (let k = 0; k < 3; k++) {
                min[k] = Math.min(min[k], vertices[i + k]);
                max[k] = Math.max(max[k], vertices[i + k]);
            }
        }
        const center = [0, 1, 2].map(k => (min[k] + max[k]) / 2);
        const halfDiagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;
        const scale = radius / halfDiagonal;

        for (let i = 0; i < vertices.length; i += 3) {
            for (let k = 0; k < 3; k++) {
                vertices[i + k] = (vertices[i + k] - center[k]) * scale;
            }
        }
        return vertices;
    }

    this.BufferData = function(vertices) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    }

    this.Init = function(surface) {
        const vertices = this.CreateSurfaceData(surface, 24, 48, 400, 120);
        this.BufferData(this.Normalize(vertices, 1.8));
    }

    // iAttribVertex — attribute location, iColor — color uniform location
    this.Draw = function(iAttribVertex, iColor, uColor, vColor) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(iAttribVertex);

        gl.uniform4fv(iColor, uColor);
        for (const line of this.uLines) {
            gl.drawArrays(gl.LINE_STRIP, line.offset, line.count);
        }

        gl.uniform4fv(iColor, vColor);
        for (const line of this.vLines) {
            gl.drawArrays(gl.LINE_STRIP, line.offset, line.count);
        }
    }
}
