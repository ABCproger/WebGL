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
 */

const AstroidalHelicoid = {
    a: 1.5,
    b: 0.4,
    c: 1.0,
    theta: Math.PI / 4,

    uMin: 0,
    uMax: 4 * Math.PI,      // two full turns of the helix (open in u)
    vMin: 0,
    vMax: 2 * Math.PI,      // full astroid (closed in v)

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


/* ---------- small vector helpers ---------- */

function sub(a, b)   { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b)   { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function len(a)      { return Math.sqrt(dot(a, a)); }
function cross(a, b) {
    return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0]
    ];
}

// Angle between vectors a and b (radians), 0 for a degenerate vector.
function angleBetween(a, b) {
    const la = len(a), lb = len(b);
    if (la < 1e-12 || lb < 1e-12) return 0;
    const c = Math.min(1, Math.max(-1, dot(a, b) / (la * lb)));
    return Math.acos(c);
}


/* ---------- mesh structures (same idea as the lecture project) ---------- */

// p — [x,y,z] position
function Vertex(p) {
    this.p = p;
    this.normal = [0, 0, 0];
    this.triangles = [];        // indices of the adjacent triangles
}

// v0, v1, v2 — vertex indices, counter-clockwise when seen from the normal side
function Triangle(v0, v1, v2) {
    this.v0 = v0;
    this.v1 = v1;
    this.v2 = v2;
    this.normal = [0, 0, 0];    // unit facet normal
}


/*
 * Builds the triangle mesh of the surface.
 *
 *   uCount — number of segments along u (sliders "U granularity"),
 *   vCount — number of segments along v (sliders "V granularity").
 *
 * Grid of vertices: row i (u = const) × column j (v = const),
 *   index(i, j) = i * vCount + j,  i = 0..uCount,  j = 0..vCount-1.
 * The v direction is closed (the astroid is a closed curve), so column
 * vCount is the same vertex as column 0 — the seam shares vertices and
 * the normals stay smooth across it.
 *
 * Every grid cell is split into two triangles:
 *
 *   (i,j+1) o----o (i+1,j+1)
 *           | \  |
 *           |  \ |
 *   (i,j)   o----o (i+1,j)
 */
function CreateSurfaceData(surface, uCount, vCount) {
    const vertices = [];
    const triangles = [];

    const index = (i, j) => i * vCount + (j % vCount);

    for (let i = 0; i <= uCount; i++) {
        const u = surface.uMin + (surface.uMax - surface.uMin) * i / uCount;
        for (let j = 0; j < vCount; j++) {
            const v = surface.vMin + (surface.vMax - surface.vMin) * j / vCount;
            vertices.push(new Vertex(surface.point(u, v)));
        }
    }

    const addTriangle = (a, b, c) => {
        const t = triangles.length;
        triangles.push(new Triangle(a, b, c));
        vertices[a].triangles.push(t);
        vertices[b].triangles.push(t);
        vertices[c].triangles.push(t);
    };

    for (let i = 0; i < uCount; i++) {
        for (let j = 0; j < vCount; j++) {
            const p00 = index(i, j);
            const p10 = index(i + 1, j);
            const p11 = index(i + 1, j + 1);
            const p01 = index(i, j + 1);
            addTriangle(p00, p10, p01);
            addTriangle(p10, p11, p01);
        }
    }

    NormalizePositions(vertices, 2.0);
    ComputeFacetNormals(vertices, triangles);
    ComputeVertexNormalsAngleWeighted(vertices, triangles);

    return PackBuffers(vertices, triangles);
}


// Moves the model to the origin and scales it into a sphere of the given
// radius, so it fits between the near and far planes of the projection.
function NormalizePositions(vertices, radius) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const vx of vertices) {
        for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], vx.p[k]);
            max[k] = Math.max(max[k], vx.p[k]);
        }
    }
    const center = [0, 1, 2].map(k => (min[k] + max[k]) / 2);
    const scale = radius / (len(sub(max, min)) / 2);

    for (const vx of vertices) {
        vx.p = [0, 1, 2].map(k => (vx.p[k] - center[k]) * scale);
    }
}


// Unit normal of every facet: (p1 − p0) × (p2 − p0), normalised.
function ComputeFacetNormals(vertices, triangles) {
    for (const t of triangles) {
        const p0 = vertices[t.v0].p, p1 = vertices[t.v1].p, p2 = vertices[t.v2].p;
        const n = cross(sub(p1, p0), sub(p2, p0));
        const l = len(n);
        t.normal = l > 1e-12 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 0, 0];
    }
}


/*
 * Facet Angle Weighted Average normal (variant 10):
 *
 *   N_vertex = normalize( Σ  α_k · n_k )
 *
 * over all facets k adjacent to the vertex, where n_k is the unit facet
 * normal and α_k is the angle of facet k at this vertex (between the two
 * edges of the triangle that leave the vertex).
 */
function ComputeVertexNormalsAngleWeighted(vertices, triangles) {
    vertices.forEach((vx, vi) => {
        const sum = [0, 0, 0];
        for (const ti of vx.triangles) {
            const t = triangles[ti];
            // The two other corners of the triangle, seen from this vertex.
            let a, b;
            if (t.v0 === vi)      { a = t.v1; b = t.v2; }
            else if (t.v1 === vi) { a = t.v2; b = t.v0; }
            else                  { a = t.v0; b = t.v1; }

            const alpha = angleBetween(sub(vertices[a].p, vx.p), sub(vertices[b].p, vx.p));
            for (let k = 0; k < 3; k++) sum[k] += alpha * t.normal[k];
        }
        const l = len(sum);
        vx.normal = l > 1e-12 ? [sum[0] / l, sum[1] / l, sum[2] / l] : [0, 0, 1];
    });
}


// Flattens the mesh into typed arrays ready for the GPU.
function PackBuffers(vertices, triangles) {
    const positions = new Float32Array(vertices.length * 3);
    const normals = new Float32Array(vertices.length * 3);
    vertices.forEach((vx, i) => {
        positions.set(vx.p, i * 3);
        normals.set(vx.normal, i * 3);
    });

    const indices = new Uint16Array(triangles.length * 3);
    triangles.forEach((t, i) => {
        indices[i * 3 + 0] = t.v0;
        indices[i * 3 + 1] = t.v1;
        indices[i * 3 + 2] = t.v2;
    });

    return { positions, normals, indices };
}


/*
 * Model — filled surface drawn from VBOs with an index buffer:
 *   iVertexBuffer — positions  (attribute "vertex"),
 *   iNormalBuffer — normals    (attribute "normal"),
 *   iIndexBuffer  — triangle indices, drawn with gl.drawElements(gl.TRIANGLES).
 */
function Model(name, gl) {
    this.name = name;
    this.gl = gl;
    this.iVertexBuffer = gl.createBuffer();
    this.iNormalBuffer = gl.createBuffer();
    this.iIndexBuffer = gl.createBuffer();
    this.count = 0;

    this.BufferData = function(data) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

        this.count = data.indices.length;
    }

    // Rebuilds the mesh with a new granularity (called by the sliders).
    this.Init = function(surface, uCount, vCount) {
        if ((uCount + 1) * vCount > 65535) {
            throw new Error('Too many vertices for 16-bit indices');
        }
        this.BufferData(CreateSurfaceData(surface, uCount, vCount));
    }

    this.Draw = function(iAttribVertex, iAttribNormal) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.vertexAttribPointer(iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(iAttribVertex);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.vertexAttribPointer(iAttribNormal, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(iAttribNormal);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    }
}


/* A single point that marks the light source position. */
function LightMarker(gl) {
    this.iVertexBuffer = gl.createBuffer();

    this.Draw = function(iAttribVertex, position) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(position), gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(iAttribVertex, 3, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(iAttribVertex);
        gl.drawArrays(gl.POINTS, 0, 1);
    }
}
