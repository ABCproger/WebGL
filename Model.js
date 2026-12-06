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

// p — [x,y,z] position, t — [s,t] texture coordinates
function Vertex(p, t) {
    this.p = p;
    this.t = t;
    this.normal = [0, 0, 0];
    this.tangent = [0, 0, 0];
    this.handedness = 1;        // sign of the bitangent: B = handedness · (N × T)
    this.triangles = [];        // indices of the adjacent triangles
}

// v0, v1, v2 — vertex indices, counter-clockwise when seen from the normal side
function Triangle(v0, v1, v2) {
    this.v0 = v0;
    this.v1 = v1;
    this.v2 = v2;
    this.normal = [0, 0, 0];    // unit facet normal
    this.tangent = [0, 0, 0];   // unit facet tangent   (direction of growing s)
    this.bitangent = [0, 0, 0]; // unit facet bitangent (direction of growing t)
}


// How many times the texture repeats along u (helix) and v (astroid),
// picked so that the bricks are roughly square on the surface.
const TEX_REPEAT_U = 12;
const TEX_REPEAT_V = 4;


/*
 * Builds the triangle mesh of the surface.
 *
 *   uCount — number of segments along u (slider "U granularity"),
 *   vCount — number of segments along v (slider "V granularity").
 *
 * Grid of vertices: row i (u = const) × column j (v = const),
 *   index(i, j) = i * (vCount + 1) + j,  i = 0..uCount,  j = 0..vCount.
 *
 * The astroid is closed in v, so column vCount has the same positions as
 * column 0. It is still a separate vertex because it needs a different
 * texture coordinate (t = TEX_REPEAT_V instead of 0). When normals and
 * tangents are averaged, the two seam columns are merged, so the lighting
 * stays smooth across the seam.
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
    const cols = vCount + 1;

    const index = (i, j) => i * cols + j;

    for (let i = 0; i <= uCount; i++) {
        const u = surface.uMin + (surface.uMax - surface.uMin) * i / uCount;
        for (let j = 0; j <= vCount; j++) {
            const v = surface.vMin + (surface.vMax - surface.vMin) * j / vCount;
            const st = [TEX_REPEAT_U * i / uCount, TEX_REPEAT_V * j / vCount];
            vertices.push(new Vertex(surface.point(u, v), st));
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

    // Seam pairs: column 0 and column vCount of every row are the same point.
    const seams = [];
    for (let i = 0; i <= uCount; i++) seams.push([index(i, 0), index(i, vCount)]);

    NormalizePositions(vertices, 2.0);
    ComputeFacetFrames(vertices, triangles);
    ComputeVertexFrames(vertices, triangles, seams);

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


function normalized(a) {
    const l = len(a);
    return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}


/*
 * Per-facet frame.
 *   normal    = normalize((p1 − p0) × (p2 − p0))
 *   tangent / bitangent — directions in which s and t grow on the facet:
 *     e1 = p1 − p0,  e2 = p2 − p0,  (Δs1, Δt1), (Δs2, Δt2) — texture deltas
 *     r = 1 / (Δs1·Δt2 − Δs2·Δt1)
 *     T = (e1·Δt2 − e2·Δt1) · r
 *     B = (e2·Δs1 − e1·Δs2) · r
 */
function ComputeFacetFrames(vertices, triangles) {
    for (const t of triangles) {
        const A = vertices[t.v0], B = vertices[t.v1], C = vertices[t.v2];
        const e1 = sub(B.p, A.p), e2 = sub(C.p, A.p);
        t.normal = normalized(cross(e1, e2));

        const ds1 = B.t[0] - A.t[0], dt1 = B.t[1] - A.t[1];
        const ds2 = C.t[0] - A.t[0], dt2 = C.t[1] - A.t[1];
        const det = ds1 * dt2 - ds2 * dt1;
        if (Math.abs(det) < 1e-12) continue;
        const r = 1 / det;
        t.tangent   = normalized([0, 1, 2].map(k => (e1[k] * dt2 - e2[k] * dt1) * r));
        t.bitangent = normalized([0, 1, 2].map(k => (e2[k] * ds1 - e1[k] * ds2) * r));
    }
}


/*
 * Per-vertex frame.
 *
 * 1. Facet Angle Weighted Average (variant 10, from PA#2) — the same angle
 *    weights are used for the normal, the tangent and the bitangent:
 *        N = Σ α_k · n_k,   T = Σ α_k · t_k,   B = Σ α_k · b_k
 *    α_k — the angle of facet k at this vertex.
 * 2. Seam vertices (column 0 and column vCount) share their sums.
 * 3. Gram–Schmidt orthogonalisation with PRIORITY OF THE NORMAL (variant 10
 *    is even): N stays as it is, T is made perpendicular to N:
 *        N  = normalize(N)
 *        T' = normalize(T − (N·T)·N)
 *    The bitangent is not stored: the shader rebuilds it as
 *        B' = handedness · (N × T'),  handedness = sign((N × T')·B).
 */
function ComputeVertexFrames(vertices, triangles, seams) {
    const sums = vertices.map((vx, vi) => {
        const n = [0, 0, 0], t = [0, 0, 0], b = [0, 0, 0];
        for (const ti of vx.triangles) {
            const tr = triangles[ti];
            // The two other corners of the triangle, seen from this vertex.
            let a, c;
            if (tr.v0 === vi)      { a = tr.v1; c = tr.v2; }
            else if (tr.v1 === vi) { a = tr.v2; c = tr.v0; }
            else                   { a = tr.v0; c = tr.v1; }

            const alpha = angleBetween(sub(vertices[a].p, vx.p), sub(vertices[c].p, vx.p));
            for (let k = 0; k < 3; k++) {
                n[k] += alpha * tr.normal[k];
                t[k] += alpha * tr.tangent[k];
                b[k] += alpha * tr.bitangent[k];
            }
        }
        return { n, t, b };
    });

    for (const [a, c] of seams) {
        for (const key of ['n', 't', 'b']) {
            const s = [0, 1, 2].map(k => sums[a][key][k] + sums[c][key][k]);
            sums[a][key] = s;
            sums[c][key] = s.slice();
        }
    }

    vertices.forEach((vx, vi) => {
        const { n, t, b } = sums[vi];
        let N = normalized(n);
        if (len(N) === 0) N = [0, 0, 1];

        let T = normalized(sub(t, N.map(x => x * dot(N, t))));
        if (len(T) === 0) {
            // tangent parallel to the normal: take any vector perpendicular to N
            T = normalized(Math.abs(N[0]) < 0.9 ? cross(N, [1, 0, 0]) : cross(N, [0, 1, 0]));
        }

        vx.normal = N;
        vx.tangent = T;
        vx.handedness = dot(cross(N, T), b) < 0 ? -1 : 1;
    });
}


// Flattens the mesh into typed arrays ready for the GPU.
function PackBuffers(vertices, triangles) {
    const positions = new Float32Array(vertices.length * 3);
    const normals   = new Float32Array(vertices.length * 3);
    const tangents  = new Float32Array(vertices.length * 4);   // xyz + handedness
    const texCoords = new Float32Array(vertices.length * 2);
    vertices.forEach((vx, i) => {
        positions.set(vx.p, i * 3);
        normals.set(vx.normal, i * 3);
        tangents.set([...vx.tangent, vx.handedness], i * 4);
        texCoords.set(vx.t, i * 2);
    });

    const indices = new Uint16Array(triangles.length * 3);
    triangles.forEach((t, i) => {
        indices[i * 3 + 0] = t.v0;
        indices[i * 3 + 1] = t.v1;
        indices[i * 3 + 2] = t.v2;
    });

    return { positions, normals, tangents, texCoords, indices };
}


/*
 * Model — filled surface drawn from VBOs with an index buffer:
 *   iVertexBuffer — positions  (attribute "vertex"),
 *   iNormalBuffer — normals    (attribute "normal"),
 *   iTangentBuffer — tangents + handedness (attribute "tangent"),
 *   iTexCoordBuffer — texture coordinates  (attribute "texCoord"),
 *   iIndexBuffer  — triangle indices, drawn with gl.drawElements(gl.TRIANGLES).
 *
 * Three textures are bound to texture units 0..2 before drawing:
 *   TMU0 — diffuse, TMU1 — specular, TMU2 — normal map.
 */
function Model(name, gl) {
    this.name = name;
    this.gl = gl;
    this.iVertexBuffer = gl.createBuffer();
    this.iNormalBuffer = gl.createBuffer();
    this.iTangentBuffer = gl.createBuffer();
    this.iTexCoordBuffer = gl.createBuffer();
    this.iIndexBuffer = gl.createBuffer();
    this.count = 0;

    this.idTextureDiffuse  = null;
    this.idTextureSpecular = null;
    this.idTextureNormal   = null;

    this.BufferData = function(data) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.iVertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iNormalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTangentBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.tangents, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.iTexCoordBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data.texCoords, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);

        this.count = data.indices.length;
    }

    // Rebuilds the mesh with a new granularity (called by the sliders).
    this.Init = function(surface, uCount, vCount) {
        if ((uCount + 1) * (vCount + 1) > 65535) {
            throw new Error('Too many vertices for 16-bit indices');
        }
        this.BufferData(CreateSurfaceData(surface, uCount, vCount));
    }

    // attribs — { vertex, normal, tangent, texCoord } attribute locations
    this.Draw = function(attribs) {
        const bind = (buffer, location, size) => {
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
            gl.enableVertexAttribArray(location);
        };
        bind(this.iVertexBuffer,   attribs.vertex,   3);
        bind(this.iNormalBuffer,   attribs.normal,   3);
        bind(this.iTangentBuffer,  attribs.tangent,  4);
        bind(this.iTexCoordBuffer, attribs.texCoord, 2);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.idTextureDiffuse);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.idTextureSpecular);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.idTextureNormal);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iIndexBuffer);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);

        gl.disableVertexAttribArray(attribs.normal);
        gl.disableVertexAttribArray(attribs.tangent);
        gl.disableVertexAttribArray(attribs.texCoord);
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
