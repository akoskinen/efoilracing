import { speedtrackScore } from './speedtrackScore.js';

// Example rider for the public profile layout. The number is the score
// for 35 rides and a win on each of three courses. The age, speed, and
// lap time beside the card are sample copy, not score inputs.
const SAMPLE = { laps: 35, places: [1, 1, 1] };

const number = document.getElementById('speedtrack-score');
number.textContent = String(speedtrackScore(SAMPLE));

const card = document.getElementById('flipCard');

function flip() {
  const flipped = card.classList.toggle('flipped');
  card.setAttribute('aria-pressed', flipped ? 'true' : 'false');
  card.setAttribute('aria-label', flipped
    ? 'Speedtrack Score. Show the number.'
    : 'Speedtrack Score. Show what the number counts.');
}

card.addEventListener('click', (event) => {
  if (event.target.closest('a')) return;
  flip();
});
card.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  flip();
});
