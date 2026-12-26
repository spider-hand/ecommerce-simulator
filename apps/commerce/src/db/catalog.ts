const catalog = [
  { id: 'headphones', name: 'Headphones', unitPriceCents: 7900 },
  { id: 'keyboard', name: 'Keyboard', unitPriceCents: 5900 },
  { id: 'monitor', name: 'Monitor', unitPriceCents: 19900 },
  { id: 'mouse', name: 'Mouse', unitPriceCents: 2900 },
  { id: 'usb-hub', name: 'USB Hub', unitPriceCents: 2400 },
]

export const seedProducts = catalog.map(product => ({
  ...product,
  iconPath: `/${product.id}.webp`,
  initialQuantity: 200,
}))

const firstNames = [
  'Ari', 'Bo', 'Cleo', 'Drew', 'Eli', 'Faye', 'Gia', 'Haru', 'Ivy', 'Jules',
  'Kai', 'Luca', 'Maya', 'Noa', 'Owen', 'Pia', 'Quinn', 'Ren', 'Sam', 'Tia',
]

const lastNames = ['Aoki', 'Bell', 'Cruz', 'Diaz', 'Evans', 'Fox', 'Gray', 'Hill', 'Ito', 'Jones']

export const seedCustomers = firstNames.flatMap((first, i) =>
  lastNames.map((last, j) => ({
    id: `customer-${String(i * lastNames.length + j + 1).padStart(3, '0')}`,
    name: `${first} ${last}`,
  })),
)
