'use strict';

/*
 * Creates a texture and starts loading an image into it.
 * Until the image arrives the texture holds a single `placeholder` pixel.
 *
 * The textures are 512×512 (power of two), so WebGL 1 allows REPEAT
 * wrapping (the texture is tiled over the surface) and mipmaps
 * (trilinear filtering, no shimmering on far parts of the surface).
 *
 * Images can't be loaded from file:// — serve the folder over http
 * (e.g. VS Code Live Server or `python3 -m http.server`).
 */
function LoadTexture(url, placeholder) {
    const texture = gl.createTexture();

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
                  new Uint8Array(placeholder));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const image = new Image();
    image.addEventListener('load', () => {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    });
    image.addEventListener('error', () => {
        console.error(`Could not load texture ${url} (open the page over http, not file://)`);
    });
    image.src = url;

    return texture;
}
