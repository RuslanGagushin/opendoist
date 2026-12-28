// The demo account: the same made-up projects and tasks as in the README's screenshots, dated from today.
import { API } from './config.mjs';

const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

/** Fills an empty server; returns what the capture needs: the token, a project and a task with everything on it. */
export async function seed() {
  const base = API + '/api/v1';
  const account = { email: 'alex@example.test', name: 'Alex Morgan', password: 'demo-pass-12345' };
  const json = { 'content-type': 'application/json' };
  let n = 0;
  let auth = {};
  const send = async (path, body, method = 'POST') => {
    const r = await fetch(base + path, { method, headers: { ...json, ...auth, 'idempotency-key': `demo-${n++}` }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
    return r;
  };
  const make = async (path, body) => {
    const j = await (await send(path, body)).json();
    return (j.task ?? j.project ?? j.section ?? j.label ?? j).id;
  };

  await send('/auth/register', account);
  const login = await send('/auth/login', account);
  auth = {
    cookie: login.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; '),
  };
  const token = (await (await send('/tokens', { name: 'demo', scope: 'full' })).json()).secret;
  auth = { authorization: 'Bearer ' + token };

  const studio = await make('/projects', { name: 'Studio website', color: '#7c3aed' });
  const home = await make('/projects', { name: 'Home', color: '#16a34a' });
  const trip = await make('/projects', { name: 'Weekend trip', color: '#f97316' });
  const design = await make('/sections', { name: 'Design', project_id: studio });
  const build = await make('/sections', { name: 'Build', project_id: studio });
  const launch = await make('/sections', { name: 'Launch', project_id: studio });
  const focus = await make('/labels', { name: 'focus', color: '#2563eb' });
  const calls = await make('/labels', { name: 'calls', color: '#db2777' });
  const errands = await make('/labels', { name: 'errands', color: '#16a34a' });

  const add = (title, { on, at, ...rest } = {}) => make('/tasks', { title, ...(on != null && { due: { date: day(on), ...(at && { time: at }) } }), ...rest });
  const complete = (id) => send(`/tasks/${id}`, { completed_at: Date.now() - 3_600_000 }, 'PATCH');

  await add('Send the invoice', { on: -1, priority: 1 });
  const review = await add('Review the homepage copy', {
    project_id: studio,
    section_id: design,
    on: 0,
    at: '10:30',
    priority: 1,
    labels: [focus],
    description: 'Check the headline, the pricing block and the footer links.',
  });
  await add('Headline and lead', { parent_id: review, project_id: studio });
  await add('Pricing block', { parent_id: review, project_id: studio });
  await complete(await add('Footer links', { parent_id: review, project_id: studio }));
  await send(`/tasks/${review}/comments`, { body: 'Anna sent the final version of the pricing text.' });
  await add('Design review with Anna', { project_id: studio, section_id: design, on: 0, at: '14:00', priority: 2, labels: [calls] });
  await add('Book train tickets', { project_id: trip, on: 0, at: '16:00' });
  await add('Make a grocery list', { project_id: home, on: 0, labels: [errands] });
  await add('Prepare the icon set', { project_id: studio, section_id: design, on: 2, priority: 3 });
  await add('Set up the staging server', { project_id: studio, section_id: build, on: 1, priority: 2 });
  await add('Connect the contact form', { project_id: studio, section_id: build, on: 3 });
  await add('Write the launch post', { project_id: studio, section_id: launch, on: 7, labels: [focus] });
  await add('Water the plants', { project_id: home, on: 1, at: '09:00', recurrence: 'every 3 days' });
  await add('Call the electrician', { project_id: home, on: 2, at: '11:00', labels: [calls], priority: 2 });
  await add('Replace the kitchen lamp', { project_id: home });
  await add('Reserve a hotel', { project_id: trip, on: 1, priority: 1 });
  await add('Pack the camera', { project_id: trip, on: 4 });
  await add('Read the onboarding notes');
  await add('Reply to Marta', { on: 3 });
  await add('Renew the domain', { on: 9, priority: 2 });
  for (const title of ['Pay the rent', 'Order new business cards']) await complete(await add(title, { project_id: home, on: 0 }));
  return { token, project: studio, task: review };
}
