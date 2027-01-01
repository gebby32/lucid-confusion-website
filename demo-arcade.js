import { navigate, routeBack } from './router.js';

const panel = document.querySelector('#demo-arcade-panel');
const crtContent = document.querySelector('#crt-content');
let resizeObserver;
let activeGame;
let activeFrame;
let activeViewport;
let menuScrollTop = 0;

const games = [
  {
    id: 'lucid-logic',
    title: 'Lucid Logic Circuit Control',
    image: './assets/demo-arcade/lucid-logic.png',
    src: './games/lucid-logic/',
  },
  {
    id: 'custom-color-cube',
    title: 'Custom Color Cube Puzzle',
    image: './assets/demo-arcade/custom-color-cube.png',
    src: './games/custom-color-cube/',
  },
  {
    id: 'confusion-derby-lucid-raceway',
    title: 'Confusion Derby: Lucid Raceway',
    image: './assets/demo-arcade/confusion-derby.png',
    src: './games/confusion-derby-lucid-raceway/',
  },
  {
    id: 'slothball',
    title: 'SlothBall',
    image: './assets/demo-arcade/slothball.png',
    src: './games/slothball/',
    pinball: true,
  },
  {
    id: 'america-park',
    title: 'America Park Pinball',
    image: './assets/demo-arcade/america-park.jpeg',
    src: './games/america-park/',
    pinball: true,
  },
  {
    id: 'the-atoms-family',
    title: 'The Atoms Family Pinball',
    image: './assets/demo-arcade/the-atoms-family.png',
    src: './games/the-atoms-family/',
    pinball: true,
  },
  {
    id: 'world-pup-soccer-1994',
    title: 'World Pup Soccer 1994',
    image: './assets/demo-arcade/world-pup-soccer-1994.png',
    src: './games/world-pup-soccer-1994/',
    pinball: true,
  },
  {
    id: 'family-dude',
    title: 'Family Dude Pinball',
    image: './assets/demo-arcade/family-dude.png',
    src: './games/family-dude/',
    pinball: true,
  },
  {
    id: 'first-action-hero',
    title: 'First Action Hero Pinball',
    image: './assets/demo-arcade/first-action-hero.png',
    src: './games/first-action-hero/',
    pinball: true,
  },
  {
    id: 'sloth-busters',
    title: 'Sloth Busters Pinball',
    image: './assets/demo-arcade/sloth-busters.png',
    src: './games/sloth-busters/',
    pinball: true,
  },
  {
    id: 'future-trauma',
    title: 'Future Trauma Pinball',
    image: './assets/demo-arcade/future-trauma.png',
    src: './games/future-trauma/',
    pinball: true,
  },
];

const selectionPath = '/demo-arcade/view';
const gamePath = game => `${selectionPath}/${game.id}`;

function imageButton(className, label, source, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `demo-image-button ${className}`;
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onClick);
  const image = document.createElement('img');
  image.src = source;
  image.alt = label;
  image.draggable = false;
  button.append(image);
  return button;
}

function fitGame() {
  if (!activeFrame || !activeViewport) return;
  const width = activeViewport.clientWidth, height = activeViewport.clientHeight;
  if (!width || !height) return;
  // Keep each unmodified game usable inside the smaller CRT viewport.
  const scale = Math.min(1, width / 640);
  activeFrame.style.width = `${width / scale}px`;
  activeFrame.style.height = `${height / scale}px`;
  activeFrame.style.transform = `scale(${scale})`;
}

function setExpanded(expanded) {
  crtContent.classList.toggle('demo-game-expanded', expanded);
  panel.querySelector('.demo-game-player')?.classList.toggle('expanded', expanded);
  // The toolbar button that changed the view is now hidden.
  activeFrame?.contentWindow.focus();
  requestAnimationFrame(fitGame);
}

function unloadGame() {
  resizeObserver?.disconnect();
  resizeObserver = null;
  activeGame = null;
  activeFrame = null;
  activeViewport = null;
  setExpanded(false);
  // Removing the browsing context stops the game's audio, timers and input.
  panel.replaceChildren();
}

function showGameSelection() {
  const previousGame = activeGame;
  unloadGame();
  const grid = document.createElement('div');
  grid.className = 'demo-game-grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', 'Choose a Demo Arcade game');

  for (const game of games) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'demo-game-tile';
    if (game.pinball) tile.classList.add('pinball');
    tile.setAttribute('aria-label', `Play ${game.title}`);
    const image = document.createElement('img');
    image.addEventListener('load', () => {
      // Fill the space above and below the original 4:3 covers only.
      if (image.naturalWidth * 3 === image.naturalHeight * 4) {
        tile.classList.add('landscape');
        tile.style.setProperty('--poster', `url("${image.src}")`);
      }
    }, { once: true });
    image.src = game.image;
    image.alt = game.title;
    image.draggable = false;
    tile.append(image);
    tile.addEventListener('click', () => navigate(gamePath(game)));
    grid.append(tile);
  }

  // Two rows fill the monitor exactly, even on devices that hide scrollbars.
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'demo-scroll';
  const atEnd = () => grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 1;
  const updateArrow = () => {
    const up = atEnd();
    more.classList.toggle('up', up);
    more.setAttribute('aria-label', up ? 'Scroll to first games' : 'Scroll to more games');
  };
  grid.addEventListener('scroll', updateArrow);
  more.addEventListener('click', () => {
    grid.scrollTop = atEnd() ? 0 : grid.scrollHeight;
  });
  panel.append(grid, more);
  if (previousGame) grid.scrollTop = menuScrollTop;
  const selected = grid.children[games.indexOf(previousGame)] ?? grid.firstElementChild;
  selected.focus({ preventScroll: true });
  // The cabinet may have resized or the game may have opened from a direct link.
  selected.scrollIntoView({ block: 'nearest' });
  updateArrow();
}

function launchGame(game) {
  menuScrollTop = panel.querySelector('.demo-game-grid')?.scrollTop ?? 0;
  unloadGame();
  activeGame = game;
  const player = document.createElement('div');
  player.className = 'demo-game-player';
  if (game.pinball) player.classList.add('pinball');

  const toolbar = document.createElement('div');
  toolbar.className = 'demo-game-toolbar';
  const backToGames = imageButton(
    'demo-games-back',
    'Back to Games',
    './assets/demo-arcade/back-to-games.png',
    () => routeBack(selectionPath),
  );
  const expand = imageButton(
    'demo-game-expand',
    'Full Screen',
    './assets/demo-arcade/full-screen.png',
    () => navigate(`${gamePath(game)}/fullscreen`),
  );
  const collapse = imageButton(
    'demo-game-collapse',
    'Back',
    './assets/demo-arcade/back.png',
    () => routeBack(gamePath(game)),
  );
  if (game.pinball) {
    // The tables pause on blur. Keep focus in the game when resizing it.
    for (const button of [expand, collapse]) {
      button.addEventListener('mousedown', event => {
        if (event.button === 0 && document.activeElement === activeFrame) event.preventDefault();
      });
    }
  }
  toolbar.append(backToGames, expand, collapse);

  activeViewport = document.createElement('div');
  activeViewport.className = 'demo-game-viewport';
  activeFrame = document.createElement('iframe');
  activeFrame.title = game.title;
  activeFrame.src = game.src;
  activeFrame.allow = 'fullscreen';
  activeFrame.addEventListener('load', () => {
    if (activeFrame?.isConnected && !panel.hidden && !crtContent.hidden) {
      activeFrame.contentWindow.focus();
    }
  }, { once: true });
  activeViewport.append(activeFrame);
  player.append(toolbar, activeViewport);
  panel.append(player);
  fitGame();
  resizeObserver = new ResizeObserver(fitGame);
  resizeObserver.observe(activeViewport);
}

export function showDemoArcade(route) {
  panel.hidden = false;
  const game = games.find(entry => entry.id === route.demoGame);
  if (!game) {
    if (!panel.querySelector('.demo-game-grid')) showGameSelection();
    return;
  }
  if (activeGame?.id !== game.id || !activeFrame?.isConnected) launchGame(game);
  setExpanded(!!route.demoExpanded);
}

export function hideDemoArcade() {
  panel.hidden = true;
  unloadGame();
}

window.addEventListener('pagehide', unloadGame);
window.addEventListener('pageshow', event => {
  if (!event.persisted || panel.hidden || crtContent.hidden) return;
  const match = location.pathname.match(/^\/demo-arcade\/view\/([^/]+)(\/fullscreen)?\/?$/);
  showDemoArcade({ demoGame: match?.[1], demoExpanded: !!match?.[2] });
});
