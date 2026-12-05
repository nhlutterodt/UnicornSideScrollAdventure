/**
 * LevelPreview.js
 * Renders the Level Studio's static SVG preview (background, sky, terrain,
 * sample obstacles and animated collectibles) from a level state object.
 */
const SVG_NS = 'http://www.w3.org/2000/svg';

const BACKGROUNDS = {
    day: 'url(#bg-day)',
    night: 'url(#bg-night)',
    sunset: 'url(#bg-sunset)'
};

export class LevelPreview {
    constructor() {
        this.bg = document.getElementById('previewBg');
        this.distant = document.getElementById('previewDistant');
        this.ground = document.querySelector('#previewGround path');
        this.obstacles = document.getElementById('previewObstacles');
        this.collectibles = document.getElementById('previewCollectibles');
    }

    /**
     * @param {Object} state - { bg, surface, flora, sky }
     */
    render(state) {
        this._renderBackground(state);
        this._renderSky(state);
        this._renderTerrain(state);
        this._renderObstacles();
        this._renderCollectibles();
    }

    _renderBackground(state) {
        this.bg.setAttribute('fill', BACKGROUNDS[state.bg]);
    }

    _renderSky(state) {
        this.distant.innerHTML = '';
        if (state.sky === 'clouds') {
            this.distant.innerHTML = `
                <circle cx="50" cy="50" r="20" fill="white" />
                <circle cx="80" cy="50" r="25" fill="white" />
                <circle cx="110" cy="50" r="20" fill="white" />
            `;
        } else if (state.sky === 'stars') {
            for (let i = 0; i < 5; i++) {
                this.distant.innerHTML += `<circle cx="${Math.random() * 400}" cy="${Math.random() * 150}" r="2" fill="white" opacity="${Math.random()}" />`;
            }
        } else if (state.sky === 'dragons') {
            this.distant.innerHTML = '<path d="M50,50 Q100,0 150,50 L100,60 Z" fill="#4A148C" opacity="0.8" />';
        }
    }

    _renderTerrain(state) {
        this.ground.setAttribute('fill', '#4CAF50');
        this.ground.setAttribute('opacity', state.surface === 'slippery' ? '0.7' : '1');
    }

    _renderObstacles() {
        this.obstacles.innerHTML = '';
        const obs1 = document.createElementNS(SVG_NS, 'g');
        obs1.innerHTML = '<path d="M0,20 L20,0 L40,20 Z" fill="#5D4037" transform="scale(1.5)" />';
        obs1.setAttribute('transform', 'translate(0, 0)');
        const obs2 = document.createElementNS(SVG_NS, 'g');
        obs2.innerHTML = '<path d="M0,20 L20,0 L40,20 Z" fill="#5D4037" transform="scale(1.5)" />';
        obs2.setAttribute('transform', 'translate(80, -10) scale(0.8)');
        this.obstacles.appendChild(obs1);
        this.obstacles.appendChild(obs2);
    }

    _renderCollectibles() {
        this.collectibles.innerHTML = '';
        for (let i = 0; i < 3; i++) {
            const g = document.createElementNS(SVG_NS, 'g');
            g.innerHTML = '<polygon points="20,0 25,12 38,12 28,20 31,32 20,25 9,32 12,20 2,12 15,12" fill="gold" />';
            const x = i * 40;
            const y = Math.abs(i - 1) * -20;
            g.setAttribute('transform', `translate(${x}, ${y})`);
            const animate = document.createElementNS(SVG_NS, 'animateTransform');
            animate.setAttribute('attributeName', 'transform');
            animate.setAttribute('type', 'translate');
            animate.setAttribute('values', `${x},${y}; ${x},${y - 5}; ${x},${y}`);
            animate.setAttribute('dur', '2s');
            animate.setAttribute('repeatCount', 'indefinite');
            animate.setAttribute('begin', `${i * 0.2}s`);
            g.appendChild(animate);
            this.collectibles.appendChild(g);
        }
    }
}
