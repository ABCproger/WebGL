'use strict';

let gl;                         // The webgl context.
let surface;                    // A surface model
let shProgram;                  // A shader program
let spaceball;                  // A SimpleRotator object that lets the user rotate the view by mouse.

function deg2rad(angle) {
    return angle * Math.PI / 180;
}


let markerProgram;              // Flat-colour program for the light marker
let lightMarker;                // Light source marker (a point)

let uGranularity = 120;          // segments along u (slider)
let vGranularity = 64;          // segments along v (slider)

let useDiffuseMap = true;       // texture checkboxes
let useSpecularMap = true;
let useNormalMap = true;

let lightAngle = 0;             // current angle of the light on its circle
let animateLight = true;
let lastTime = 0;

const LIGHT_RADIUS = 2.0;       // radius of the light circle (model space)
const LIGHT_HEIGHT = 0.5;       // light height along the helical axis
const LIGHT_SPEED  = 0.8;       // radians per second


// Constructor
function ShaderProgram(name, program) {

    this.name = name;
    this.prog = program;

    this.Use = function() {
        gl.useProgram(this.prog);
    }
}


/* Model-space light position: circular motion around the helical (z) axis. */
function lightPositionModel() {
    return [
        LIGHT_RADIUS * Math.cos(lightAngle),
        LIGHT_RADIUS * Math.sin(lightAngle),
        LIGHT_HEIGHT
    ];
}


/* Draws the lit surface and the light marker. */
function draw() {
    gl.clearColor(0,0,0,1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    /* Single-point perspective projection. */
    let projection = m4.perspective(Math.PI/6, 1, 7, 13);

    /* Get the view matrix from the SimpleRotator object.*/
    let modelView = spaceball.getViewMatrix();

    let rotateToPointZero = m4.axisRotation([0.707,0.707,0], 0.7);
    let translateToPointZero = m4.translation(0,0,-10);

    // The helical axis of the surface is z; turn it to the vertical (y) axis.
    let axisUp = m4.xRotation(-Math.PI/2);

    let matAccum0 = m4.multiply(rotateToPointZero, m4.multiply(modelView, axisUp) );
    let matAccum1 = m4.multiply(translateToPointZero, matAccum0 );

    // Normals are transformed by the inverse-transpose of ModelView.
    let normalMatrix = m4.transpose(m4.inverse(matAccum1));

    // Light position is multiplied by ModelView before it goes to the GPU,
    // so the light circles around the surface even when the user rotates it.
    let lightModel = lightPositionModel();
    let lightEye = m4.transformPoint(matAccum1, lightModel);

    /* Textured surface. */
    shProgram.Use();
    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, matAccum1);
    gl.uniformMatrix4fv(shProgram.iProjectionMatrix, false, projection);
    gl.uniformMatrix4fv(shProgram.iNormalMatrix, false, normalMatrix);
    gl.uniform3fv(shProgram.iLightPosition, lightEye);

    gl.uniform1i(shProgram.iTMU0, 0);
    gl.uniform1i(shProgram.iTMU1, 1);
    gl.uniform1i(shProgram.iTMU2, 2);
    gl.uniform1f(shProgram.iUseDiffuseMap,  useDiffuseMap  ? 1 : 0);
    gl.uniform1f(shProgram.iUseSpecularMap, useSpecularMap ? 1 : 0);
    gl.uniform1f(shProgram.iUseNormalMap,   useNormalMap   ? 1 : 0);

    surface.Draw(shProgram.attribs);

    /* Light marker. */
    markerProgram.Use();
    gl.uniformMatrix4fv(markerProgram.iModelViewProjectionMatrix, false,
                        m4.multiply(projection, matAccum1));
    gl.uniform4fv(markerProgram.iColor, [1, 1, 1, 1]);
    lightMarker.Draw(markerProgram.iAttribVertex, lightModel);
}


/* Animation loop: moves the light along its circle. */
function tick(time) {
    const dt = lastTime ? (time - lastTime) / 1000 : 0;
    lastTime = time;
    if (animateLight) {
        lightAngle = (lightAngle + LIGHT_SPEED * dt) % (2 * Math.PI);
    }
    draw();
    requestAnimationFrame(tick);
}


/* Rebuilds the surface mesh with the slider values. */
function rebuildSurface() {
    surface.Init(AstroidalHelicoid, uGranularity, vGranularity);
    document.getElementById("uValue").textContent = uGranularity;
    document.getElementById("vValue").textContent = vGranularity;
    document.getElementById("stats").textContent =
        `${(uGranularity + 1) * vGranularity} vertices, ${surface.count / 3} triangles`;
}


/* Hooks up the sliders and the checkbox. */
function initControls() {
    const uSlider = document.getElementById("uSlider");
    const vSlider = document.getElementById("vSlider");
    uSlider.value = uGranularity;
    vSlider.value = vGranularity;

    uSlider.addEventListener("input", () => {
        uGranularity = parseInt(uSlider.value);
        rebuildSurface();
    });
    vSlider.addEventListener("input", () => {
        vGranularity = parseInt(vSlider.value);
        rebuildSurface();
    });

    const checkbox = (id, get, set) => {
        const el = document.getElementById(id);
        el.checked = get();
        el.addEventListener("change", () => set(el.checked));
    };
    checkbox("animateLight", () => animateLight,   v => animateLight = v);
    checkbox("diffuseMap",   () => useDiffuseMap,  v => useDiffuseMap = v);
    checkbox("specularMap",  () => useSpecularMap, v => useSpecularMap = v);
    checkbox("normalMap",    () => useNormalMap,   v => useNormalMap = v);
}


/* Initialize the WebGL context. Called from init() */
function initGL() {
    let prog = createProgram( gl, vertexShaderSource, fragmentShaderSource );

    shProgram = new ShaderProgram('Textured', prog);
    shProgram.attribs = {
        vertex:   gl.getAttribLocation(prog, "vertex"),
        normal:   gl.getAttribLocation(prog, "normal"),
        tangent:  gl.getAttribLocation(prog, "tangent"),
        texCoord: gl.getAttribLocation(prog, "texCoord")
    };
    shProgram.iModelViewMatrix  = gl.getUniformLocation(prog, "ModelViewMatrix");
    shProgram.iProjectionMatrix = gl.getUniformLocation(prog, "ProjectionMatrix");
    shProgram.iNormalMatrix     = gl.getUniformLocation(prog, "NormalMatrix");
    shProgram.iLightPosition    = gl.getUniformLocation(prog, "lightPosition");
    shProgram.iTMU0             = gl.getUniformLocation(prog, "iTMU0");
    shProgram.iTMU1             = gl.getUniformLocation(prog, "iTMU1");
    shProgram.iTMU2             = gl.getUniformLocation(prog, "iTMU2");
    shProgram.iUseDiffuseMap    = gl.getUniformLocation(prog, "useDiffuseMap");
    shProgram.iUseSpecularMap   = gl.getUniformLocation(prog, "useSpecularMap");
    shProgram.iUseNormalMap     = gl.getUniformLocation(prog, "useNormalMap");

    let mprog = createProgram( gl, markerVertexShaderSource, markerFragmentShaderSource );

    markerProgram = new ShaderProgram('Marker', mprog);
    markerProgram.iAttribVertex              = gl.getAttribLocation(mprog, "vertex");
    markerProgram.iModelViewProjectionMatrix = gl.getUniformLocation(mprog, "ModelViewProjectionMatrix");
    markerProgram.iColor                     = gl.getUniformLocation(mprog, "color");

    surface = new Model('Astroidal Helicoid', gl);
    lightMarker = new LightMarker(gl);
    rebuildSurface();

    // Placeholders: grey colour, no shine, flat normal (0,0,1).
    surface.idTextureDiffuse  = LoadTexture("./textures/diffuse.png",  [200, 200, 200, 255]);
    surface.idTextureSpecular = LoadTexture("./textures/specular.png", [0, 0, 0, 255]);
    surface.idTextureNormal   = LoadTexture("./textures/normal.png",   [128, 128, 255, 255]);

    gl.enable(gl.DEPTH_TEST);
}


/* Creates a program for use in the WebGL context gl, and returns the
 * identifier for that program.  If an error occurs while compiling or
 * linking the program, an exception of type Error is thrown.  The error
 * string contains the compilation or linking error.  If no error occurs,
 * the program identifier is the return value of the function.
 * The second and third parameters are strings that contain the
 * source code for the vertex shader and for the fragment shader.
 */
function createProgram(gl, vShader, fShader) {
    let vsh = gl.createShader( gl.VERTEX_SHADER );
    gl.shaderSource(vsh,vShader);
    gl.compileShader(vsh);
    if ( ! gl.getShaderParameter(vsh, gl.COMPILE_STATUS) ) {
        throw new Error("Error in vertex shader:  " + gl.getShaderInfoLog(vsh));
     }
    let fsh = gl.createShader( gl.FRAGMENT_SHADER );
    gl.shaderSource(fsh, fShader);
    gl.compileShader(fsh);
    if ( ! gl.getShaderParameter(fsh, gl.COMPILE_STATUS) ) {
       throw new Error("Error in fragment shader:  " + gl.getShaderInfoLog(fsh));
    }
    let prog = gl.createProgram();
    gl.attachShader(prog,vsh);
    gl.attachShader(prog, fsh);
    gl.linkProgram(prog);
    if ( ! gl.getProgramParameter( prog, gl.LINK_STATUS) ) {
       throw new Error("Link error in program:  " + gl.getProgramInfoLog(prog));
    }
    return prog;
}


/**
 * initialization function that will be called when the page has loaded
 */
function init() {
    let canvas;
    try {
        canvas = document.getElementById("webglcanvas");
        gl = canvas.getContext("webgl");
        if ( ! gl ) {
            throw "Browser does not support WebGL";
        }
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not get a WebGL graphics context.</p>";
        return;
    }
    try {
        initGL();  // initialize the WebGL graphics context
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not initialize the WebGL graphics context: " + e + "</p>";
        return;
    }

    spaceball = new TrackballRotator(canvas, draw, 0);

    initControls();
    requestAnimationFrame(tick);
}
