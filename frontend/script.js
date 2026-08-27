const API_URL = 'http://localhost:5000/api/items';

async function loadItems() {
  const res = await fetch(API_URL);
  const items = await res.json();
  document.getElementById('itemList').innerHTML =
    items.map(i => `<li>${i.name}</li>`).join('');
}

async function addItem() {
  const name = document.getElementById('itemInput').value;
  await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  loadItems();
}

loadItems();