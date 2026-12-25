// The first walk. `open` shows the start page and what it asks the server for. Give every line "NO ROUTE FOR THIS" a route,
// as the app's own API file and its types describe it. Then walk the tasks, and take the .skip off the walks below.
const { server, open, press, type, back, wait, say } = require('./walk');

let orders; // what the server knows
beforeEach(() => {
  orders = [];
  server.routes = {
    'GET /me': () => ({ name: 'Ana', credit: 5 }),
    'GET /orders/:id': ({ id }) => orders[Number(id) - 1],
    'POST /orders': ({ body }) => {
      if (orders.length === 5) throw { status: 409, data: { message: 'No credit left' } };
      return orders[orders.push({ id: orders.length + 1, ...body }) - 1];
    },
  };
});
/** From the start page to the last press, as a person goes. A start in the middle of the app puts other pages below. */
async function toTheLastPress() {
  // clock: the day on the phone. first: what the app has kept from earlier, saved with its own modules, such as a sign-in.
  await open('/', { clock: '2027-01-12T09:00:00', first: () => require('expo-secure-store').setItemAsync('token', 'token-1') });
  await press('Rye loaf'); // the name as it stands in the record between [ and ]; its beginning is enough
}

test('the app opens', async () => {
  await open('/');
  await wait(2000);
});

test.skip('two quick presses, while the first answer is on its way', async () => {
  await toTheLastPress();
  server.next('POST /orders', { wait: 1500 });
  server.next('POST /orders', { wait: 1500 });
  await press('Order', 2);
  await wait(4000);
  say(`AT THE SERVER: ${orders.length} orders`);
});

test.skip('the order arrives, its answer is lost, the person presses again', async () => {
  await toTheLastPress();
  server.next('POST /orders', { answer: 'never' }); // or 'cut' for a broken connection, or 504
  await press('Order');
  await wait(25000);
  say(`AT THE SERVER: ${orders.length} orders`);
  await press('Order');
  await wait(2000);
  say(`AT THE SERVER: ${orders.length} orders`);
});

test.skip('what was typed is there again after Back', async () => {
  await toTheLastPress();
  await type('Note', 'No seeds, please');
  await back();
  await press('Rye loaf');
});
