import { CycloneGameEngine } from './engine.js'

const root = document.getElementById('game-root')
if (!root) throw new Error('Missing #game-root container')
new CycloneGameEngine(root)
