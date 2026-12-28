/**
 * Everything the Appearance window can choose from. This is only data: `render` turns it into pictures, and
 * `ui` lists it.
 */

/**
 * Colour sets. `objects` are given to new objects in turn, and position i means the same role in every set, so that
 * changing the set can recolour what is there. `hues` tell things apart in one picture, such as the pieces of a graph.
 */
const set = (id, name, objects, hues) => ({ id, name, objects, hues: [...hues, ...objects].slice(0, 10) });
export const COLOR_SETS = [
  set('vivid', 'Vivid', ['#518bfe', '#f6533e', '#02b999', '#e58803', '#bd65f9', '#12a6e0', '#e14f97'],
    ['#6aa9ff', '#ffb454', '#04da9e', '#ff74de', '#fe6b71', '#b9a3ff', '#dbe20b', '#08dcf7', '#da9345', '#9aa7b8']),
  set('muted', 'Muted', ['#5b8def', '#d9705f', '#4fb39a', '#d6904a', '#b07ad9', '#5aa3c9', '#c96a94'],
    ['#6aa9ff', '#ffb454', '#5fd3a5', '#e98bd0', '#f0787a', '#b9a3ff', '#d9e06b', '#6fd6e8', '#c99a6b', '#9aa7b8']),
  set('pastel', 'Pastel', ['#9db8ff', '#ffab9f', '#8fdcc2', '#ffc98a', '#d6b0ff', '#93d4f2', '#ffa9cd'],
    ['#9db8ff', '#ffc98a', '#8fdcc2', '#ffa9cd', '#ffab9f', '#d6b0ff', '#dfe59a', '#93d4f2', '#e0bf9b', '#bcc4d0']),
  // After Okabe and Ito: these stay different with every common kind of colour blindness.
  set('safe', 'Colour-blind safe', ['#2f8fd0', '#e0651a', '#12a87e', '#e69f00', '#cc79a7', '#56b4e9', '#f0e442'],
    ['#56b4e9', '#e69f00', '#12a87e', '#f0e442', '#e0651a', '#cc79a7', '#2f8fd0', '#c9ced6', '#8a7a5c', '#9aa7b8']),
  set('ember', 'Ember', ['#ff8a3d', '#e8443a', '#ffc23d', '#d0407f', '#ff7d6b', '#c07232', '#f5b08f'],
    ['#ff8a3d', '#ffd35c', '#e8443a', '#d0407f', '#f5b08f', '#c07232', '#ff7d6b', '#ffe9ad', '#a34a5c', '#b8a79a']),
  set('mono', 'Greys', ['#c3ccd8', '#8a95a5', '#e9edf3', '#6d7888', '#a8b3c2', '#dbe1e9', '#7d8998'],
    ['#e9edf3', '#8a95a5', '#c3ccd8', '#6d7888', '#dbe1e9', '#a8b3c2', '#7d8998', '#b6bfcb', '#98a3b2', '#5f6a79']),
];

/** From weak to strong. Lightness always rises, so the order can be read without telling hues apart. */
export const STRENGTH_GRADIENTS = [
  { id: 'lagoon', name: 'Lagoon', low: 'blue', high: 'yellow', stops: ['#3f55d1', '#0495ba', '#00be85', '#b3d107', '#ffe27a'] },
  { id: 'viridis', name: 'Viridis', low: 'purple', high: 'yellow', stops: ['#5a3f94', '#3b6c9e', '#21918c', '#5ec962', '#fde725'] },
  { id: 'magma', name: 'Magma', low: 'purple', high: 'cream', stops: ['#5b2a8c', '#a3307e', '#e8505b', '#fb9b6b', '#fcf0b8'] },
  { id: 'fire', name: 'Fire', low: 'red', high: 'pale yellow', stops: ['#8c1d1d', '#d0361d', '#f2711c', '#fbb034', '#fff3b0'] },
  { id: 'ice', name: 'Ice', low: 'blue', high: 'white', stops: ['#28489e', '#2f77cc', '#45a8e6', '#93d4f5', '#f2fbff'] },
  { id: 'grey', name: 'Grey', low: 'dark', high: 'white', stops: ['#555c66', '#7d858f', '#a5adb7', '#ced4dc', '#ffffff'] },
];

/** From negative to positive. Both ends move away from a grey middle, so grey is always zero. */
export const SIGN_GRADIENTS = [
  { id: 'blue-orange', name: 'Blue to orange', low: 'blue', high: 'orange', stops: ['#3f8cff', '#6d9cd8', '#8d9197', '#e38a41', '#ff8a3d'] },
  { id: 'blue-red', name: 'Blue to red', low: 'blue', high: 'red', stops: ['#3b7cff', '#6f98dc', '#8d9197', '#d9706c', '#ff4b4b'] },
  { id: 'purple-green', name: 'Purple to green', low: 'purple', high: 'green', stops: ['#b35cff', '#a583c9', '#8d9197', '#66b07a', '#2fcf5b'] },
  { id: 'teal-pink', name: 'Teal to pink', low: 'teal', high: 'pink', stops: ['#00c9c0', '#5fafac', '#8d9197', '#d177a8', '#ff5cae'] },
];

/** The space around the objects. `line` is the grid, `grid` its strength, `text` the numbers on the axes. */
export const ENVIRONMENTS = [
  { id: 'slate', name: 'Slate', top: '#17191c', bottom: '#17191c', line: '#c7d1e0', grid: 1, text: '#9aa1aa', bright: false },
  { id: 'black', name: 'Black', top: '#000000', bottom: '#000000', line: '#c7d1e0', grid: 1, text: '#9aa1aa', bright: false },
  { id: 'midnight', name: 'Midnight', top: '#1a2b57', bottom: '#070a14', line: '#a9c2ff', grid: 1.1, text: '#a3b1cf', bright: false },
  { id: 'dusk', name: 'Dusk', top: '#4b2c56', bottom: '#17121d', line: '#f0c8dc', grid: 1.1, text: '#c2aebc', bright: false },
  { id: 'blueprint', name: 'Blueprint', top: '#174a7c', bottom: '#103a64', line: '#cfe6ff', grid: 1.8, text: '#c3dbf2', bright: false },
  { id: 'paper', name: 'Paper', top: '#f6f7f8', bottom: '#dde2e8', line: '#2c3947', grid: 1.6, text: '#4c5661', bright: true },
  { id: 'white', name: 'White', top: '#ffffff', bottom: '#ffffff', line: '#2c3947', grid: 1.3, text: '#4c5661', bright: true },
];

/** The colours of the app itself, which styles.css holds under these ids. `environment` is the background that belongs to it. */
export const THEMES = [
  { id: 'gray', name: 'Gray', environment: 'slate' },
  { id: 'black', name: 'Black', environment: 'black' },
  { id: 'white', name: 'White', environment: 'white' },
];

/** Graphs for a printed page: dark lines on white, whatever the app itself looks like. */
export const PRINT = { id: 'print', name: 'White, for print', top: '#ffffff', bottom: '#ffffff', line: '#2c3947', grid: 1.3, text: '#3a434d', bright: true, print: true };

/** How surfaces are lit: light from everywhere, from the main lamp, from a second lamp, and the strength of highlights. */
export const LIGHTS = [
  { id: 'studio', name: 'Studio', amounts: [0.16, 0.85, 0.18, 0.12] },
  { id: 'soft', name: 'Soft', amounts: [0.5, 0.48, 0.12, 0] },
  { id: 'glossy', name: 'Glossy', amounts: [0.06, 0.92, 0.1, 0.55] },
  { id: 'flat', name: 'Flat', amounts: [1, 0, 0, 0] },
];

export const SURFACE_PAINTS = [{ id: 'own', name: 'Own colour' }, { id: 'height', name: 'Gradient by height' }];
