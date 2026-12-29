const pages = document.querySelectorAll('.page');
const links = document.querySelectorAll('nav a[data-route]');
const titles = { ana: 'Ana Sayfa', haqqinda: 'Haqqında', galeri: 'Galeri' };

function route() {
  const name = location.hash.replace('#', '') || 'ana';
  const target = document.getElementById(name);
  const id = target && target.classList.contains('page') ? name : 'bulunamadi';

  pages.forEach(p => p.classList.toggle('active', p.id === id));
  links.forEach(a => a.classList.toggle('active', a.dataset.route === id));
  document.title = titles[id] || 'Sayfa bulunamadı';
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
route();

/* Karusel */
const carousel = document.getElementById('carousel');
const track = carousel.querySelector('.carousel-track');
const slides = track.querySelectorAll('.slide');
const dotsWrap = carousel.querySelector('.dots');
let current = 0;

slides.forEach((_, i) => {
  const dot = document.createElement('button');
  dot.setAttribute('aria-label', `${i + 1}. slayt`);
  dot.addEventListener('click', () => goTo(i));
  dotsWrap.appendChild(dot);
});

function goTo(index) {
  current = (index + slides.length) % slides.length;
  track.style.transform = `translateX(-${current * 100}%)`;
  dotsWrap.querySelectorAll('button').forEach((d, i) => d.classList.toggle('active', i === current));
}

carousel.querySelector('.prev').addEventListener('click', () => goTo(current - 1));
carousel.querySelector('.next').addEventListener('click', () => goTo(current + 1));

document.addEventListener('keydown', e => {
  if (!carousel.offsetParent) return; // yalnız galeri görünürken
  if (e.key === 'ArrowLeft') goTo(current - 1);
  if (e.key === 'ArrowRight') goTo(current + 1);
});

goTo(0);

/* Dark / Light mod */
const themeBtn = document.getElementById('themeToggle');

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  themeBtn.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
  localStorage.setItem('theme', theme);
}

themeBtn.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  applyTheme(next);
});

applyTheme(localStorage.getItem('theme') === 'light' ? 'light' : 'dark');
