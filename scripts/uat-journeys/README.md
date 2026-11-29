# Extra demo journeys

One file per feature, e.g. `review-request.cjs`, so builders working in parallel don't edit the same lines.
Each file exports an async function that receives the helpers from `scripts/uat.cjs` and records results with `check(id, name, ok, detail)`:

```js
module.exports = async ({ BASE, sim, g, check, setCaller, call, press, say, text, textsTo, setTime }) => {
  await setCaller('07700 900901');
  await text('Hi, can Gary fit a smart thermostat? SE12 8AA');
  const t = await textsTo('+447700900901');
  check('RV1', 'Review request: …', t.length > 0);
};
```

Use your own caller numbers (07700 9009xx) and check ids (two or three letters + number) so they don't collide with other journeys.
Journeys run in file-name order after the built-in ones, against the same demo data.
