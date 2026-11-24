// Anisotropic filtering for every ground and wall texture: the renderer clamps this to what the GPU supports (WebGLTextures), so 16 means "the maximum".
// Low keeps 8 (a phone pays for every extra tap). Together with mipmaps this is what keeps the paving, the road and the far facades from crawling.
import { settings } from './settings.js';
export const aniso = (): number => (settings.quality === 'low' ? 8 : 16);
