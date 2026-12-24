// What each task says on the one sheet, whatever its kind: the quiet line, the question, why, the blocks (what is claimed or
// asked on the left, what shows it on the right), and the bar (what follows the press, the press, the quiet way out).
// Every task, person and number is a sample of visor's public gallery (ui-gallery/seed), so a mockup and a picture of today
// tell the same task. Marks: you, stop, work, wait, late, ok (proven), bad (not met), gap (not checked), todo, past, none, lock, chief, aside.
(() => {
  /** The tasks: parts are Intent, Build, Evaluate, Land, each [mark, words]; subs are the rows of the part in hand. */
  const tasks = {
    refund: { title: 'Refund a bake', key: 'SHOP-38', project: 'shop', urgent: true, age: 34, at: 1, purpose: 'A customer whose bake we cancel gets their money back on their card within five days.',
      parts: [['past', 'You agreed 3 requirements'], ['you', 'Plan ready, 2 choices'], ['todo', ''], ['todo', '']], 
      done: [['A cancel by the shop refunds the full price', 'SHOP-38'], ['The refund reaches the card within five days', 'SHOP-38'], ['Staff see on the booking where the refund stands', 'You said it on Monday']], not: ['A refund when the customer cancels'], touches: ['The live Stripe account, and the shop\'s balance'] },
    calendar: { title: 'Staff calendar view', project: 'kit', age: 72, at: 3, purpose: 'Staff see each bay\'s bookings for the day on one screen.',
      parts: [['past', 'You agreed 1 requirement'], ['past', '1 step done'], ['past', 'You accepted it at 14:20'], ['stop', 'Stopped: one test fails']], subs: [['past', 'Wait for its turn', null, 'Fix early bookings went first, at 13:58.'], ['past', 'Bring it up to date with main', null, 'Claude joined it with the change of 13:58, and kept both.', 'git merge origin/main\n2 files joined by Claude'], ['bad', 'Run the whole check', 'ask'], ['todo', 'Put it on main', null, 'By itself, once the whole check passes.']],
      done: [['The calendar shows 4 bays from 7:00 to 22:00', 'You said it on Friday']], steps: [['ok', 'Add the day calendar', '4 bays and 31 bookings for 18 November, the count in the database.']] },
    backfill: { title: 'Backfill booking times', key: 'SHOP-50', project: 'shop', age: 6, at: 1, purpose: 'Every past booking shows how long its bake took.',
      parts: [['past', 'You agreed 1 requirement'], ['you', 'Step 2 of 2: a command'], ['todo', ''], ['todo', '']], subs: [['past', 'Write the script', null, 'A trial run on a copy listed 18,204 bookings to fill, with no error.', 'node scripts/backfill-durations.js\n18,204 to fill, 0 errors. Nothing was written.'], ['you', 'Run it on staging', 'ask']],
      done: [['Every booking since January shows a time', 'SHOP-50']], steps: [['ok', 'Write the script', 'A trial run on a copy listed 18,204 bookings to fill, with no error.'], ['you', 'Run it on staging', 'Waits for your press.']] },
    credits: { title: 'Credits on receipts', key: 'SHOP-41', project: 'shop', age: 3, at: 0, purpose: 'A customer reads on the receipt how many bakes they have left.',
      parts: [['you', 'Question 2 of 3'], ['todo', ''], ['todo', ''], ['todo', '']], subs: [['past', 'Which receipt', null, 'You said: only the email. The printer goes away in March.'], ['you', 'When none are left', 'ask'], ['todo', 'Show the end date', null, 'Should the receipt say when the credits end? It comes after this one.']], subs2: [['past', 'Which receipt', null, 'You said: only the email. The printer goes away in March.'], ['past', 'When none are left', null, 'You said it just now.'], ['you', 'Show the end date', 'ask']], done: [] },
    report: { title: 'Fix double bookings', key: 'SHOP-52', project: 'kit', age: 12, at: 2, purpose: 'Two customers can never book the same bay for the same time.',
      plan: 'You approved its plan on Tuesday', brief: [['The problem', 'Two customers stood at bay 2 for the same bake, twice this month.'], ['The screens', 'The booking form and the staff calendar.'], ['The tickets around it', 'After Fix late bookings, before Staff calendar view.'], ['A word', 'A clash: two bookings of one bay for the same time.']], parts: [['past', 'You agreed 3 requirements'], ['past', '2 steps done, 1 after the merge'], ['you', 'Finished, 1 requirement not met'], ['todo', '']], 
      done: [['A second booking for a taken slot is refused', 'You said it on Tuesday'], ['The form offers the next free slot', 'You said it on Tuesday'], ['The staff calendar draws a midnight booking on both days', 'You added it on Tuesday']],
      steps: [['ok', 'Check both days for a booking that crosses midnight', '14 tests pass. Without the new check, the clash test fails.', 'npm test -- slots\n14 pass, 0 fail'], ['ok', 'Show the clash in the booking form', 'Seen at phone and laptop width, in Chrome.', 'npm run test:e2e -- booking\n6 pass, 0 fail'], ['todo', 'Book bay 2 at 23:30 twice in the live shop', 'After the merge.']] },
    prices: { title: 'Export prices as a PDF', key: 'SHOP-36', project: 'shop', age: 21, at: 3, purpose: 'Staff can print the price list as a one-page PDF.',
      parts: [['past', 'You agreed 1 requirement'], ['past', '2 steps done'], ['past', 'Accepted at 15:21'], ['you', '2 pull requests to open']], done: [['The PDF fits one A4 page', 'SHOP-36']], steps: [['ok', 'Render the price list as a PDF', 'One page, 24 prices, printed once at the office.'], ['ok', 'Add the Print button in the staff app', 'It downloads the PDF. The real iPad was not checked.']] },
    hours: { title: 'Hours on booking', key: 'SHOP-31', st: 'In review', project: 'shop', age: 48, at: 3, purpose: 'A customer sees the shop\'s opening hours before picking a slot.',
      parts: [['past', 'You agreed 1 requirement'], ['past', '1 step done'], ['past', 'You accepted it on Monday'], ['you', '3 replies to post']], done: [['The booking page shows today\'s hours', 'SHOP-31']], steps: [['ok', 'Show the hours above the slot picker', 'Open today 7:00 to 22:00, and Closed on 25 December.']] },
    gift: { title: 'Gift cards at the till', key: 'SHOP-44', project: 'shop', age: 9, at: 1, purpose: 'Staff sell a gift card at the till and the card shows its balance.',
      parts: [['past', 'You agreed 1 requirement'], ['you', 'A message for Marie'], ['todo', ''], ['todo', '']], subs: [['you', 'The message', 'ask'], ['work', 'Sell a gift card at the till', null, 'The till sells one. Claude checks the balance that the card shows.']], done: [['A sold card shows its balance', 'SHOP-44']] },
    stripe: { title: 'Stripe or Square', project: 'notes', age: 55, at: 2, answer: true, purpose: 'You know which provider costs the shop less per month, at today\'s volume.',
      parts: [['past', 'You asked it on Monday'], ['past', '2 steps done'], ['you', 'The answer is ready']], done: [['Both fees are computed on the payments of October', 'You said it on Monday'], ['Each number names where it comes from', 'You said it on Monday']] },
    reminders: { title: 'Booking reminders', project: 'shop', age: 131, at: 0, purpose: 'A customer gets one text message two hours before a booked bake, with a link to cancel.',
      parts: [['you', 'Is this what you want?'], ['todo', ''], ['todo', ''], ['todo', '']], subs: [['past', 'Text or email', null, 'You said: a text, no email.'], ['past', 'How long before', null, 'You said: two hours.'], ['past', 'Cancel from the text', null, 'The chief answered: yes, with a link that frees the slot. The ticket asks for it.']], done: [] },
    bay: { title: 'Bay on receipts', key: 'SHOP-72', st: 'In review', project: 'shop', age: 17, at: 3, purpose: 'The receipt names the bay of the bake.',
      parts: [['past', 'You agreed 1 requirement'], ['past', '1 step done'], ['past', 'You accepted it on Monday'], ['you', 'Approved, not merged']], done: [['A receipt shows its bay', 'SHOP-72']], steps: [['ok', 'Print the bay on the receipt', 'Bay 2 under the time, and no line for a walk-in.']] },
    closures: { title: 'Bay closures', project: 'kit', age: 190, at: 0, purpose: 'When staff close a bay, its bookings move to the other bays.', parts: [['stop', 'Did not start'], ['todo', ''], ['todo', ''], ['todo', '']], done: [] },
    short: { title: 'Fix receipt rounding', project: 'kit', age: 4, at: 2, purpose: 'Receipts round each line to the cent, so the total matches the card charge.',
      parts: [['past', 'You agreed 1 requirement'], ['past', '1 step done'], ['you', 'Changed as you asked'], ['todo', '']], done: [['The receipt total is the card charge, to the cent', 'You said it at 11:20']], steps: [['ok', 'Round each line, then add', 'The 1,412 receipts of October match their card charge.']] },
    timer: { title: 'Bay timer on screen', key: 'SHOP-74', st: 'In review', project: 'shop', age: 26, at: 3, purpose: 'The bay screen counts down the minutes left in the bake.', parts: [['past', 'You agreed 1 requirement'], ['past', '2 steps done'], ['past', 'You accepted it on Monday'], ['you', 'New words to approve']], done: [['The bay screen shows the minutes left', 'SHOP-74']], steps: [['ok', 'Count down on the bay screen', 'It showed 4 min left, 8 min into a bake of 12.'], ['ok', 'Say when it ends', 'At 0 the screen says Done.']] },
    imports: { title: 'Import old bookings', project: 'shop', age: 95, at: 1, purpose: 'Last year\'s bookings show in the history of each customer.', parts: [['past', 'You agreed 1 requirement'], ['you', 'Step 2 of 3 is yours'], ['todo', ''], ['todo', '']], subs: [['past', 'Write the importer', null, 'It read a sample of 20 rows: 18 new customers, 2 updated.', 'npm test -- import\n9 pass, 0 fail'], ['you', 'Export the 2025 bookings', 'ask'], ['todo', 'Import them on a copy', null, 'Claude does it, as soon as the file is there.']], done: [['Every booking of 2025 is in its customer\'s history', 'You said it on Friday']] },
    weekends: { title: 'Double weekends', project: 'big', age: 38, at: 1, purpose: 'Each booking rule counts double on a weekend.', parts: [['past', 'You agreed 1 requirement'], ['stop', 'Stopped twice on step 1'], ['todo', ''], ['todo', '']], subs: [['stop', 'Double each rule on a weekend', 'ask']], done: [['Every booking rule doubles on Saturday and Sunday', 'You said it on Tuesday']] },
    clean: { title: 'Block bay to clean', project: 'shop', age: 50, at: 3, purpose: 'Staff can block a bay for cleaning, and customers cannot book it then.', parts: [['past', 'You agreed 1 requirement'], ['past', '2 steps done'], ['past', 'You accepted it on Friday'], ['stop', 'Closed, not merged']], done: [['A booking on a blocked bay is refused', 'You said it on Thursday']], steps: [['ok', 'Block a bay in the API', 'A booking on bay 2 was refused until 14:00.']] },
    packages: { key: 'SHOP-58', st: 'Jira refused its new status', stBad: true, title: 'Split app packages', project: 'shop', age: 200, at: 3, purpose: 'The customer app and the staff app ship on their own.', parts: [['past', 'You agreed 2 requirements'], ['past', '3 steps done'], ['past', 'You accepted it on Monday'], ['you', 'GitHub blocks the merge']], done: [['Each app builds alone', 'You said it last week']], steps: [['ok', 'Split the shared code', 'Both apps build and start.']] },
    price: { title: 'Price on bay screen', project: 'shop', age: 2900, at: 3, purpose: 'The bay screen shows the price of the bake in progress.', parts: [['past', 'You agreed 1 requirement'], ['past', '1 step done'], ['past', 'You accepted it on Monday'], ['you', 'No reviewer yet']], done: [['The bay screen shows the price', 'You said it last week']], steps: [['ok', 'Show the price on the bay screen', 'The preview showed 12.00 above the countdown.']] },
    r1: { title: 'Refuse a second refund', project: 'shop', age: 90, go: 'reviews/r1', purpose: 'A refund can never be paid twice.' },
    r2: { title: 'Hide a cancelled booking', project: 'shop', age: 14, go: 'reviews/r2', purpose: 'A cancelled booking no longer stands on the calendar.' },
    mainred: { title: 'Main of shop', project: 'shop', age: 140, system: true, purpose: 'Nothing lands on shop while its own check fails.' },
    alex: { title: 'Alex, on Slack', project: 'shop', age: 37, go: 'messages/alex', purpose: 'Alex tests the gift card.' },
    sync: { folds: ['The command that ran'], title: 'Block the sync ticket', key: 'SHOP-73', st: 'Blocked', project: 'shop', age: null, at: 2, over: 'Done at 12:55, as you asked', took: '40 s, with nothing asked of you', purpose: 'SHOP-73 waits until the new till is there.', parts: [['past', 'You typed the exact words'], ['past', '1 command run'], ['past', 'Read back at 12:55'], ['none', 'No code changed']], done: [['SHOP-73 reads Blocked, with your reason on it', 'You typed it at 12:54']], steps: [['ok', 'Move it in Jira', 'Read back from Jira at 12:55: Blocked. It was In progress.']] },
    slack: { title: 'Slack is not read', project: 'shop', age: 20, system: true, purpose: 'What colleagues write reaches the task it belongs to, and you.' },
    text: { title: 'Text the receipt', key: 'SHOP-22', st: 'Done', project: 'shop', age: null, at: 3, over: 'Merged into main at 14:58', took: '4 days, 3 h of them waiting on you', purpose: 'A customer can get the receipt as a text message.', parts: [['past', 'You agreed 2 requirements'], ['past', '2 steps done'], ['past', 'You accepted it on Monday'], ['past', 'Merged at 14:58']], done: [['A receipt reaches the phone within a minute', 'SHOP-22'], ['A customer can turn it off', 'SHOP-22']], steps: [['ok', 'Send the receipt as a text', 'It reached a test phone in 9 seconds.'], ['ok', 'Add the switch to the account', 'With the switch off, nothing was sent.']] },
    early: { title: 'Fix early bookings', project: 'kit', age: null, at: 3, over: 'Merged into main at 13:58', took: '4 h, 6 min of it waiting on you', purpose: 'A booking made before 7:00 lands on the right day.', parts: [['past', 'You agreed 1 requirement'], ['past', '1 step done'], ['past', 'You accepted it at 13:52'], ['past', 'Merged at 13:58']], done: [['A booking at 6:30 shows on its own day', 'You said it this morning']], steps: [['ok', 'Read the day from the booking\'s own time', 'A booking at 6:30 on 24 December showed on 24 December.']] },
    soaps: { folds: ['The whole report, 1 page', 'What Claude read: 2 invoices'], title: 'Compare soaps', project: 'notes', age: null, at: 2, answer: true, over: 'Answered at 13:20', took: '2 h, 12 min of it waiting on you', purpose: 'You know which soap supplier costs less per bake.', parts: [['past', 'You asked it this morning'], ['past', '2 steps done'], ['past', 'You read it at 13:20']], done: [['The cost per bake names its invoice', 'You said it this morning']], steps: [['ok', 'Divide each invoice of October by its bakes', 'Two invoices, 1,934 bakes.']] },
    receipts: { title: 'Receipts in the app', project: 'shop', age: null, at: 3, over: 'Merged into main at 12:31', took: '3 days, 2 h of them waiting on you', purpose: 'A customer sees a receipt for each bake in the app.', parts: [['past', 'You agreed 1 requirement'], ['past', '2 steps done'], ['past', 'You accepted it on Monday'], ['past', 'Merged at 12:31']], done: [['The app lists a receipt for each bake', 'You said it on Friday']], steps: [['ok', 'List the receipts in the app', 'A customer with 12 bakes saw 12 receipts.'], ['ok', 'Serve the receipts of a customer', 'Another customer\'s receipt is refused.']] },
    tabs: { folds: [], title: 'Order tabs by work', project: 'kit', age: null, at: 1, over: 'Ended by you at 12:14', took: '2 days, 20 min of them waiting on you', purpose: 'The tabs follow the order the work runs.', parts: [['past', 'You agreed 1 requirement'], ['none', 'Ended before step 1'], ['none', 'Nothing to check'], ['none', 'Nothing was merged']], done: [['The tabs follow the order the work runs', 'You said it on Friday']], steps: [['none', 'Order the tabs', 'Not done.']] },
    balance: { title: 'Card balance', key: 'SHOP-45', project: 'shop', age: 2, at: 1, purpose: 'A customer reads the balance of a gift card on the website.', parts: [['past', 'You agreed 1 requirement'], ['you', 'Asks for access'], ['todo', ''], ['todo', '']], subs: [['you', 'Read the old gift cards', 'ask'], ['todo', 'Show the balance on the site', null, 'It starts once the old cards are read.']], done: [['The site shows the balance of each card', 'SHOP-45']] },
    partner: { title: 'Say why sync stops', key: 'SHOP-61', project: 'shop', age: 30, at: 2, purpose: 'SHOP-61 says why the partner sync is blocked, and the partner knows it too.', parts: [['past', 'You typed the exact words'], ['past', '1 of 2 done'], ['you', '1 of 2 not done'], ['none', 'No code changed']], done: [['SHOP-61 says why the sync is blocked', 'You typed it at 15:10'], ['The partner knows it too', 'You typed it at 15:10']] },
    orphans: { title: 'Drop orphan users', key: 'BIG-2273', project: 'big', age: 65, at: 3, purpose: 'A customer whose loyalty record is gone can still delete their account.', parts: [['past', 'You agreed 1 requirement'], ['past', '2 steps done'], ['past', 'You accepted it at 14:37'], ['you', 'How does it reach main?']], done: [['The account goes, and the app says so', 'BIG-2273']], steps: [['ok', 'Delete the account with no loyalty record', 'The account of a test customer went, and the app said so.'], ['ok', 'Say why when it cannot', 'With an open bill, the app names it.']] },
    slotprice: { title: 'Price on slot picker', key: 'SHOP-64', project: 'shop', age: 40, at: 1, purpose: 'A customer sees the price of each slot before picking it.', done: [] },
    // what asks nothing
    tips: { title: 'Add tips at checkout', key: 'CS-47', project: 'shop', age: 11, at: 1, purpose: 'A customer can add a 10, 15 or 20 percent tip when paying.', parts: [['past', 'You agreed 2 requirements'], ['work', 'Step 2 of 3'], ['todo', ''], ['todo', '']], subs: [['past', 'Add the tip to the payment', null, 'A payment of 20.00 with a 15 percent tip charged 23.00, in test mode.', 'npm test -- payments\n22 pass, 0 fail'], ['work', 'Show the choices at checkout', 'ask'], ['todo', 'Show the tip on the receipt', null, 'The receipt names the tip on a line of its own.']], done: [['The checkout offers three tips and none', 'CS-47'], ['The receipt shows the tip apart', 'CS-47']] },
    fleet: { title: 'Book fleet bays', project: 'shop', age: 20, at: 3, urgent: true, purpose: 'A customer can book two bays at once.', done: [] },
    late: { title: 'Fix late bookings', project: 'kit', age: 7, at: 2, purpose: 'A booking made after 22:00 lands on the right day.', done: [] },
    tiers: { title: 'Rename loyalty tiers', project: 'shop', age: 5, at: 1, purpose: 'Customers see the new tier names Bronze, Silver and Gold everywhere in the app.', done: [] },
    lobby: { title: 'Dark theme for lobby TV', project: 'shop', age: 3, at: 2, purpose: 'The lobby TV page reads well in a dark room.', done: [] },
    loyalty: { title: 'Rebuild loyalty', key: 'SHOP-70', project: 'shop', age: 2, at: 1, purpose: 'Customers earn and spend loyalty points on every bake.', parts: [['past', 'You agreed 3 requirements'], ['you', 'Step 23 of 40: a command'], ['todo', ''], ['todo', '']], subs: [['past', '22 steps done', null, 'Each one opens here, with what showed that it works.'], ['you', 'Copy the points', 'ask'], ['todo', '17 steps to come', null, 'The next one reads the points from the new table.']], done: [['A bake earns points, and points pay for a bake', 'SHOP-70']] },
    french: { title: 'French booking emails', key: 'SHOP-29', project: 'shop', age: 1580, at: 1, purpose: 'A French-speaking customer gets every booking email in French.', parts: [['past', 'You agreed 1 requirement'], ['you', 'Marie is late, usually 4 h'], ['todo', ''], ['todo', '']], subs: [['past', 'Pick the language from the profile', null, 'A customer in French got the French email, in a test.', 'npm test -- emails\n8 pass, 0 fail'], ['late', 'Add the French emails', 'ask']], done: [['Each of the 4 booking emails has a French version', 'SHOP-29']] },
    tv: { title: 'Bake queue on the TV', key: 'SHOP-33', st: 'In review', project: 'shop', age: 205, at: 3, purpose: 'Customers waiting in the lobby see the queue and their place in it.', parts: [['past', 'You agreed 2 requirements'], ['past', '3 steps done'], ['past', 'You accepted it at 9:10'], ['wait', 'Julia, for 3 h']], subs: [['past', 'kit #40, merged', null, 'The place in the queue. It merged at 11:05.'], ['wait', 'shop #131, in review', 'ask']], done: [['The lobby TV shows the queue', 'SHOP-33'], ['Each customer sees their place', 'SHOP-33']], steps: [['ok', 'Show the queue on the TV page', 'The page showed 4 bakes in the right order.'], ['ok', 'Add the place to the text', 'It said: you are third.']] },
    sound: { title: 'Bay timer sound', project: 'shop', age: 9, at: 3, purpose: 'The bay screen plays a sound when the bake ends.', done: [] },
    baketime: { title: 'Bake time on receipts', project: 'kit', age: 380, at: 1, purpose: 'The receipt names how long the bake took.', done: [] },
    baynames: { title: 'Bay names on receipts', project: 'kit', age: 70, at: 3, purpose: 'Every receipt names its bay, the past ones included.', done: [] },
    points: { title: 'Points on receipts', project: 'shop', age: null, at: 1, purpose: 'A receipt shows the points a customer earned on the bake.', done: [] },
    coupons: { title: 'Drop old coupons', project: 'shop', age: null, at: 1, purpose: 'Expired coupon codes no longer show in the staff app.', done: [] },
  };
  for (const [id, t] of Object.entries(tasks)) t.id = id;

  const ask = {
    refund: {
      open: 'Read the plan', kind: 'Plan to approve', undo: 'Step 4 cannot be undone', state: 'Plan ready, 2 choices',
      q: 'Approve the plan to refund a cancelled bake?',
      why: 'It sends money back through the live Stripe account. A revert stops new refunds. Money already sent stays sent.',
     
      blocks: [
        { type: 'choice', key: 'who', q: 'Who decides that a customer gets money back?', side: 'Staff cancel about 30 bakes a month.',
          options: [ { label: 'A manager confirms', effect: 'The refund waits until a manager confirms it.', rec: 'a wrong cancel would pay out before anyone can stop it' }, { label: 'Any cancel by the shop', effect: 'Every cancel by staff refunds at once, with no second check.' } ] },
        { type: 'choice', key: 'part', q: 'Can a customer get back only part of the price?', side: null,
          options: [ { label: 'Full refunds only', effect: 'Each refund returns the whole price.', rec: 'the ticket asks for nothing else' }, { label: 'Staff pick the amount', effect: 'The cancel form gets one more field.' } ] },
        { type: 'rows', title: 'Not checked', rows: [ { mark: 'gap', claim: 'If Stripe\'s test account says when a refund arrived', proof: 'Step 2 tries it first. Without it, the state on the booking comes late.' } ] },
        { type: 'rows', title: '4 steps', rows: [
          { n: 1, claim: 'Add the refunds table', proof: 'Applied and undone on a copy of the database.' },
          { n: 2, claim: 'Refund through Stripe when the shop cancels', proof: 'A second refund of the same booking is refused.' },
          { n: 3, claim: 'Show on the booking where the refund stands', proof: 'In the staff app.' },
          { n: 4, mark: 'lock', claim: 'Refund one real bake on the live account', proof: 'Cannot be undone. It asks you again before it runs.' } ] },
        { type: 'map', title: 'What it touches', boxes: [['Staff app', 'shows the refund', 'changed'], ['Shop API', 'cancels and refunds', 'changed'], ['Database', 'a refunds table', 'new'], ['Stripe', 'sends the money', 'same']] },
        { type: 'rows', title: 'Not in this plan', rows: [ { mark: 'none', claim: 'A refund when the customer cancels' }, { mark: 'none', claim: 'Store credit instead of money' } ] },
        { type: 'folds', items: ['What the plan rests on: SHOP-38, payments.ts, Stripe\'s page on refunds', 'The way chosen, and the one left aside', 'Drawn: the messages, the code, the tables, the states', 'What a second agent doubted: 1 of 3, fixed in step 2', 'Who checks the work: the whole test run, two reviewers, and a security pass because it moves money'] } ],
      bar: { need: 'Both choices are yours. Nothing is picked for you.', after: 'Claude starts on step 1. Nothing reaches the live account before step 4, which asks you again.', press: 'Approve the plan', quiet: 'Ask for changes' },
      result: 'Approved with your 2 choices. Claude starts on step 1.', expected: 'The chief\'s guess was the same.', then: { mark: 'work', state: 'Step 1 of 4' } },

    report: {
      open: 'Read the report', kind: 'Finished work', undo: 'A revert undoes it', state: 'Finished, 1 requirement not met', even: true,
      q: 'Accept the double booking fix with 1 of 3 requirements not met?',
      why: '3 requirements: 2 checked, 1 not met. 1 more thing was not checked.',
      blocks: [
        { type: 'rows', title: 'What you asked for', heads: ['What you asked for', 'What was seen'], rows: [
          { mark: 'bad', claim: 'The staff calendar draws a midnight booking on both days', proof: 'It still draws it on the first day only.', art: 'days' },
          { mark: 'gap', claim: 'The notice for a taken slot, in Safari', proof: 'Not checked. Only Chrome was opened.' },
          { mark: 'ok', claim: 'A second booking for a taken slot is refused', proof: 'Two browsers booked bay 2 at 23:30, seconds apart. Only the first was kept.' },
          { mark: 'ok', claim: 'The form offers the next free slot', proof: 'It offered 00:30 on the same bay, and a press booked it.', art: 'clash' } ] },
        { type: 'rows', title: 'Differs from the plan', rows: [
          { mark: 'none', claim: 'It also checks bookings that end exactly at midnight', proof: 'They sat on two days and clashed unseen. The chief agrees.' } ] },
        { type: 'rows', title: 'Decided for you', rows: [ { mark: 'chief', claim: 'The next free slot moves in steps of 30 minutes', proof: 'The form offers a slot every 30 minutes.', act: 'Decide it myself', opts: ['Every 30 minutes', 'Every 15 minutes', 'The minute the bake before it ends'] } ] },
        { type: 'map', title: 'What changed', side: 'The check now reads both days of a booking. Two reviewers read it, and both remarks are fixed.', boxes: [['Booking form', 'shows the clash', 'changed'], ['Slots service', 'reads both days', 'changed'], ['Database', '', 'same']] },
        { type: 'rows', title: 'Left for after the merge', rows: [ { mark: 'todo', claim: 'Book bay 2 at 23:30 twice in the live shop', proof: 'Claude does it, and says what it saw.' } ] },
        { type: 'rows', title: 'Could come later', rows: [ { mark: 'none', claim: 'A booking that runs over two midnights', proof: 'Nobody can book one today.', idea: true } ] },
        { type: 'folds', items: ['The diff: 4 files, +96 -21', 'Try it yourself, in 4 steps', 'Every check that ran: all passed', 'Which case is refused, as a table', 'Drawn: the messages, the code, the tables', '2 small choices, with their reasons'] } ],
      bar: { after: 'It merges into main after one last check, about 7 min.', press: 'Accept with 1 not met', quiet: 'Ask for changes', both: ['Claude fixes it, then asks you again', 'It is on main in about 7 min'] },
      result: 'Accepted with 1 not met. It merges after one last check.', expected: 'The chief\'s guess was: Ask for changes.', then: { mark: 'work', state: 'Last check before main' } },

    short: {
      open: 'Read the report', kind: 'Finished work, sent back once', undo: 'A revert undoes it', state: 'Finished, changed as you asked',
      q: 'Accept the receipt rounding fix?', why: 'Your change is in, and the one requirement was checked. Nothing is missing.',
      blocks: [
        { type: 'rows', title: 'What you sent it back for', heads: ['What you sent it back for', 'What changed'], rows: [ { mark: 'ok', claim: 'Round each line, not only the total', proof: 'Each line is rounded first, and then they are added.' } ] },
        { type: 'rows', title: 'What you asked for', heads: ['What you asked for', 'What was seen'], rows: [ { mark: 'ok', claim: 'The receipt total is the card charge, to the cent', proof: 'All 1,412 receipts of October match. 9 were one cent off before.', art: 'receipt' } ] },
        { type: 'map', title: 'What changed', side: 'It rounds each line before it adds them. One reviewer read it, with no remark.', boxes: [['Receipts', 'rounds, then adds', 'changed'], ['Checkout', '', 'same']] },
        { type: 'folds', items: ['The diff: 2 files, +31 -58', 'Every check that ran: all passed'] } ],
      bar: { after: 'It merges into main of the kit repository after one last check, about 7 min.', press: 'Accept it', quiet: 'Ask for changes' },
      result: 'Accepted. It merges after one last check.', expected: 'The chief guessed the same, as the last 47 times.', teach: '', trust: ['Let the chief accept these', 'From now on the chief accepts finished work with every requirement checked, that a revert undoes. You see each one.', 'It could take over finished work with every requirement checked, that a revert undoes.'], then: { mark: 'work', state: 'Last check before main' } },

    backfill: {
      open: 'See the command', kind: 'Command to run', undo: 'A second command undoes it', state: 'A command for staging',
      q: 'Fill in the bake time of 18,204 old bookings on staging?',
      why: 'Step 2 of the work you agreed. Production comes later, and asks you again.',
      holds: 'Bake time on receipts',
      target: { label: 'Runs on', name: 'staging database', sub: 'shop-staging.internal. Not production.' },
      blocks: [
        { type: 'code', title: 'The command', text: 'DATABASE_URL=$STAGING_DB node scripts/backfill-durations.js --apply\n# $STAGING_DB is shop-staging.internal, read 10 s ago', out: '500 of 18,204\n4,500 of 18,204\n18,204 of 18,204 filled, 0 errors' },
        { type: 'rows', title: 'What it does', rows: [
          { mark: 'none', claim: 'Fills one empty field, once', proof: 'A booking that has a time keeps it.' },
          { mark: 'none', claim: 'Takes about 4 minutes', proof: '500 bookings at a time.' },
          { mark: 'none', claim: 'The way back empties the field again', proof: 'Tried on a copy: 18,204 back to empty.' } ] },
        { type: 'rows', title: 'Checked before', rows: [ { mark: 'ok', claim: 'It is the staging database', proof: 'Read from the running setup 10 s ago, not from the command.' }, { mark: 'gap', claim: 'Why 312 receipts have no booking', proof: 'Not checked. The command leaves them as they are.' }, { mark: 'ok', claim: 'A trial run changed nothing', proof: 'On last night\'s copy: 18,204 to fill, no error.' } ] } ],
      bar: { need: 'Tick where it runs, then press.', after: 'About 4 min, in this task\'s terminal. The result shows here.', press: 'Run it on staging', quiet: 'Do not run it', ask: 'What should Claude do instead?' },
      result: 'Running on staging since 15:42.', later: 'It ran: 18,204 bookings filled, no error. Claude checks the report.', then: { mark: 'work', state: 'Running on staging' }, noBack: 'Stop it' },

    // its password opens only at the Mac: the phone says so before anything else, and does not put it first
    loyalty: {
      open: 'See the command', mac: true, kind: 'Command to run', undo: 'Can be undone until step 24', state: 'A command for production', far: 'A command, at your Mac',
      q: 'Copy the points of 2,310 customers on production?',
      why: 'Step 23 of 40 of the work you agreed. The old points stay where they are until step 24, so it can run again.',
      target: { label: 'Runs on', name: 'production database', sub: 'shop-prod.internal. Real customers.' },
      blocks: [
        { type: 'code', title: 'The command', text: 'op run -- node scripts/copy-points.js --apply', out: '500 of 2,310\n1,500 of 2,310\n2,310 of 2,310 copied, 0 errors' },
        { type: 'rows', title: 'What it does', rows: [ { mark: 'none', claim: 'Copies each customer\'s points into the new table', proof: 'No customer sees a change before step 30.' }, { mark: 'none', claim: 'Takes about 6 minutes', proof: '500 customers at a time.' } ] },
        { type: 'rows', title: 'Checked before', rows: [ { mark: 'ok', claim: 'It is the production database', proof: 'Read from the running setup 10 s ago, not from the command.' }, { mark: 'ok', claim: 'It ran on staging', proof: '2,310 customers, and the same total of points before and after.' } ] } ],
      bar: { need: 'Tick where it runs, then press.', after: 'Your Mac asks you to allow it. About 6 min.', press: 'Run it on production', quiet: 'Do not run it', ask: 'What should Claude do instead?', far: 'It needs a password that only your Mac can open, so it runs from there. It stays in your list.' },
      result: 'Running on production since 15:42.', later: 'It ran: 2,310 customers, the same total of points.', then: { mark: 'work', state: 'Running on production' }, noBack: 'Stop it' },

    credits: {
      open: 'See the options', kind: 'Question 2 of 3', undo: 'You can change it later', state: 'What shows at 0 bakes left?',
      q: 'What should a customer read once their credits are used up?',
      why: 'It decides whether the receipt also sells more credits. About 40 customers reach zero each month.',
      blocks: [
        { type: 'choice', key: 'a', q: null, own: true, options: [
          { label: 'An offer', effect: 'They read 0 bakes left, and a link to buy more credits.', rec: 'most customers who run out buy again within a week' },
          { label: 'Only the count', effect: 'They read 0 bakes left and nothing else.' },
          { label: 'Let each shop choose', effect: 'One more switch in the shop\'s settings, off to begin with.' } ] },
        { type: 'rows', title: 'Already settled', rows: [ { mark: 'past', claim: 'Only the email receipt changes', proof: 'You said it: the printer goes away in March.', act: 'Change', opts: ['Only the email receipt', 'The printed one too'] }, { mark: 'past', claim: 'The shop already counts the bakes left', proof: 'Read in the code, in credits.ts.' } ] },
        { type: 'folds', items: ['Why it asks, and what Claude read: 2 facts', 'The question in Claude\'s exact words'] } ],
      bar: { need: 'Pick one, or say it in your own words.', after: 'The last question follows: does the receipt say when credits end?', press: 'Answer', name: true, quiet: null },
      result: 'Answered.', expected: 'The chief\'s guess was the same.', surprised: 'The chief\'s guess was: An offer.', then: { mark: 'work', state: 'Question 3 comes' },
      // the last question of the same task opens in the same place by itself: nothing in it is picked, so no press can answer it unread
      follow: { kind: 'Question 3 of 3', undo: 'You can change it later', state: 'Say when credits end?',
        q: 'Should the receipt say when the credits end?', why: 'Credits end 12 months after they were bought. 1 customer in 6 loses bakes that way.',
        blocks: [
          { type: 'choice', key: 'b', q: null, own: true, options: [
            { label: 'Only in its last month', effect: 'The end date shows for the last 30 days.', rec: 'you chose the same for gift cards', art: 'rlast' },
            { label: 'On every receipt', effect: 'The end date stands under the count.', art: 'rall' }, { label: 'Never', effect: 'The app shows it, the receipt does not.', art: 'rnone' } ] },
          { type: 'rows', title: 'Already settled', rows: [ { mark: 'past', claim: 'What shows at 0 bakes left', proof: 'You said it just now.', act: 'Change', opts: ['An offer', 'Only the count', 'Let each shop choose'] }, { mark: 'past', claim: 'Only the email receipt changes', proof: 'You said it: the printer goes away in March.', act: 'Change', opts: ['Only the email receipt', 'The printed one too'] } ] } ],
        bar: { need: 'Pick one, or say it in your own words.', after: 'Claude then writes back what you want, for you to agree.', press: 'Answer', name: true, quiet: null },
        result: 'Answered.', expected: 'The chief\'s guess was the same.', surprised: 'The chief\'s guess was: Only in its last month.', then: { mark: 'work', state: 'Writes back what you want' } } },

    calendar: {
      open: 'See what stopped', kind: 'Stopped, nobody is on it', undo: null, state: 'Not merged: early bookings', stop: true,
      q: 'Not merged: a booking at 6:30 has no place on the calendar',
      why: 'Since 13:58 customers can book from 6:00. You agreed a calendar from 7:00 to 22:00. Claude joined the two changes, and one test still fails.',
      holds: 'Bay names on receipts',
      blocks: [
        { type: 'choice', key: 'fix', q: 'What should staff see before 7:00?', options: [ { label: 'Start the day at 6:00', effect: 'The calendar shows 6:00 to 22:00, and merges by itself after the whole check.', rec: 'staff see every booking in its place', result: 'Claude starts the day at 6:00. It merges by itself.' }, { label: 'One line above the day', effect: 'It lists what starts before 7:00.', result: 'Claude adds the line. It merges by itself.' }, { label: 'Do not merge it for now', effect: 'The work is kept. Bay names on receipts goes first.', result: 'Not merged. The work is kept.', then: { mark: 'aside', state: 'Kept, not merged' } } ] },
        { type: 'diff', title: 'Where they collide', side: 'Joined by Claude at 14:31. 211 of 212 test files pass.', sides: [['main, since 13:58: Fix early bookings', "openFrom: '06:00'"], ['This task', "dayStart: '07:00'"]] },
        { type: 'rows', title: 'How far it got', on: 'phone', rows: [ { mark: 'past', claim: 'Wait for its turn' }, { mark: 'past', claim: 'Bring the work up to date with main' }, { mark: 'bad', claim: 'Run the whole check' }, { mark: 'todo', claim: 'Merge it into main' } ] },
        { type: 'folds', items: ['The 3 tries, with their times', 'The 13:58 change, whole'] } ],
      bar: { need: 'Until you pick, nothing merges and Bay names on receipts waits.', after: 'Claude starts now. Bay names on receipts waits behind it.', press: 'Go on', name: true, quiet: null },
      result: 'Claude is on it.', then: { mark: 'work', state: 'Changes the calendar' } },

    alex: {
      open: 'Read the answer', kind: 'Message from Alex, QA', undo: 'Others see it at once', state: 'Cannot buy on staging',
      q: 'Send this answer to Alex?', why: 'Alex cannot test the gift card, because nobody can buy on staging. Step 2 of Gift cards at the till waits for it.',
      target: { label: 'Goes to', name: 'Alex, QA', sub: 'In your conversation, on Slack.' },
      blocks: [ { type: 'letters', items: [ { head: 'Alex, at 15:05', ask: 'since we can\'t buy on staging ca va etre difficile', body: 'Bien vu. Je te crée une carte de test déjà payée, comme ça tu peux vérifier le solde sans acheter.', side: 'Is it true?', proof: 'Claude made one on staging last week, and its balance showed.', edit: true } ] },
        { type: 'rows', title: 'Said before', rows: [ { mark: 'none', claim: 'You asked Alex for a test account', proof: '11:40, from Gift cards at the till' }, { mark: 'none', claim: 'Alex: oui, je te l\'envoie', proof: '12:20' } ] } ],
      bar: { need: 'Tick who gets it, then press.', after: 'Claude makes the test card too.', press: 'Send it to Alex', quiet: 'Do not answer', alt: { result: 'Nothing was sent.', then: { mark: 'past', state: 'Not answered' } } },
      result: 'Sent to Alex at 15:42.', then: { mark: 'wait', state: 'Alex: the answer' }, noBack: 'Open Slack' },

    slack: {
      open: 'Sign in again', kind: 'Something stopped being read', undo: null, state: 'Since 15:22: sign in again', stop: true,
      q: 'Slack asks you to sign in again', why: 'Nothing was read since 15:22. A message that needs you would not show here.',
      blocks: [ { type: 'rows', title: 'What is still read', rows: [ { mark: 'ok', claim: 'GitHub', proof: '10 s ago' }, { mark: 'ok', claim: 'Every task', proof: '10 s ago' }, { mark: 'bad', claim: 'Slack', proof: 'At 15:22. It answered: signed out.' } ] } ],
      bar: { after: 'Slack\'s own page opens. What was missed is read at once.', press: 'Sign in to Slack', quiet: 'Leave Slack off', alt: { result: 'Slack stays off, and the Overview says so.', then: { mark: 'aside', state: 'Off, by you' } } },
      result: 'Read again. 2 messages came in between, none for you.', then: { mark: 'past', state: 'Read again' } },

    // a wait past its usual time is an ask: only the person writes to a colleague, so the reminder stands ready
    french: {
      open: 'See what you can do', kind: 'A wait past its usual time', undo: null, state: 'Marie is late, usually 4 h',
      q: 'Marie has not sent the French text. Go on without it?', why: 'French booking emails has waited for it for 26 h. Marie usually takes 4 h.',
      blocks: [
        { type: 'choice', key: 'n', q: null, options: [ { label: 'Go on with Claude\'s own French', effect: 'Claude writes it now. It merges only once Marie has read it.', rec: 'the work goes on, and no customer reads a text that Marie did not', result: 'Claude writes the French now. It merges once Marie has read it.', then: { mark: 'work', state: 'Writes the French' } }, { label: 'Remind Marie', effect: 'The message below goes out on Slack at once, under your name. The work waits for the answer.', result: 'Sent to Marie at 15:42.', noBack: 'Open Slack' }, { label: 'Leave it until tomorrow', effect: 'It asks you again at 9:00 if nothing came.', result: 'Left until tomorrow at 9:00.' } ] },
        { type: 'letters', title: 'The reminder, if you send it', items: [ { head: null, body: 'Salut Marie, as-tu pu regarder les 4 courriels en français? Le reste est prêt, il manque juste tes textes.', side: 'Asked once', proof: 'Yesterday at 13:20, in Slack. No answer yet.', edit: true } ] },
        { type: 'rows', title: 'The 2 steps', on: 'phone', rows: [ { mark: 'ok', claim: 'Pick the language from the customer\'s profile', proof: 'A customer in French got the French email, in a test.' }, { mark: 'late', claim: 'Add the French emails', proof: 'Waits for Marie.' } ] } ],
      bar: { need: 'Until you pick, the task waits for Marie.', after: 'Claude starts at once. Marie reads the text in the pull request.', press: 'Go on', name: true, quiet: null },
      result: 'Done.', then: { mark: 'wait', state: 'Marie: the French copy' } },

    prices: {
      open: 'Read the 2 pull requests', kind: 'Pull requests to open', undo: 'Others see them at once', state: '2 pull requests to open',
      q: 'Open 2 pull requests for the printed price list?', why: 'You accepted the work at 15:21, and every test passed. Nothing is on GitHub yet.', each: ['Open', 'pull request', 'pull requests'],
      target: { label: 'Opens on', name: 'shop and staff-app', sub: 'On GitHub, under your name. Marie reviews both.' },
      blocks: [
        { type: 'letters', items: [
          { head: 'shop', title: '[SHOP-36] feat(prices): render the price list as a pdf', body: 'Staff copy the price list by hand to print it for the lobby, and the copy drifts from the till. GET /prices.pdf returns the till\'s own prices on one A4 page.', side: '6 files, +210 -4', proof: 'One page, 24 prices. Printed once at the office.' },
          { head: 'staff-app', title: '[SHOP-36] feat(prices): add a print button to the price list', body: 'Staff need one press to print the price list. The screen gets a Print button that downloads the PDF.', side: '3 files, +54 -2', proof: 'Seen on a simulated iPhone.', gap: 'The iPad at the desk was not checked.' } ] } ],
      bar: { need: 'Tick where they open, then press.', after: 'SHOP-36 moves to In review. You merge later.', press: 'Open 2 pull requests', quiet: 'Ask for changes' },
      result: '2 pull requests are open: shop #161, staff-app #82.', then: { mark: 'wait', state: 'GitHub: the checks' }, noBack: 'Open GitHub' },

    hours: {
      open: 'Read the 3 replies', kind: 'Replies to a review', undo: 'Others see them at once', state: '3 replies to post',
      q: 'Post 3 replies to Marie, Julia and Copilot?', why: 'They reviewed the opening hours. Two remarks are fixed in the code, one asks back.', each: ['Post', 'reply', 'replies'],
      target: { label: 'Goes to', name: 'shop #127', sub: 'On GitHub, under your name.' },
      blocks: [
        { type: 'letters', items: [
          { head: 'Marie, on hours.ts line 18', ask: 'Holidays are not handled: the page says open on Christmas.', body: 'Fixed: the hours now read the holidays table, and Christmas shows Closed.', side: 'Fixed in the code', proof: 'The page says Closed on 25 December.' },
          { head: 'Julia, on the hours banner', ask: 'Use the shared Banner component instead of a new div.', body: 'Done: the hours use Banner with the info tone.', side: 'Fixed in the code', proof: 'The old div is gone.' },
          { head: 'Copilot, on hours.ts line 5', ask: 'Should the hours come from the CMS instead of a constant?', body: 'The CMS has no hours field yet. Do you want a ticket to add one, or is the constant fine for now?', side: 'Nothing changed', proof: 'It asks back.' } ] } ],
      bar: { need: 'Tick where they go, then press.', after: 'The 2 fixed conversations close. The next word is theirs.', press: 'Post 3 replies', quiet: 'Ask for changes' },
      result: '3 replies posted on shop #127.', fail: 'Not posted: GitHub did not answer. Nobody saw anything.', then: { mark: 'wait', state: 'Marie and Julia: their review' }, noBack: 'Open GitHub' },

    gift: {
      open: 'Read the message', kind: 'Message to send', undo: 'Others see it at once', state: 'A message for Marie',
      q: 'Send this to Marie?', why: 'Marie asked in the shop channel: can staff sell a gift card at the till before Friday?',
      target: { label: 'Goes to', name: 'Marie, product owner', sub: 'Under Marie\'s question in the shop channel, on Slack.' },
      blocks: [
        { type: 'letters', items: [ { head: null, body: 'Yes: the till sells a gift card today, and the card shows its balance. The balance check on the website comes next week.', side: 'Is it true?', proof: 'On staging, a sold card showed 50.00.', gap: '"Next week" is your plan for SHOP-45. No date is set.', edit: true } ] } ],
      bar: { need: 'Tick who gets it, then press.', after: 'What Marie answers comes back to this task.', deaf: 'Slack is not read since 15:22: you see Marie\'s answer there, not here.', press: 'Send it to Marie', quiet: 'Do not send it', alt: { result: 'Not sent. The task goes on.', then: { mark: 'work', state: 'Step 1 of 1' } } },
      result: 'Sent to Marie at 15:42.', then: { mark: 'work', state: 'Step 1 of 1' }, noBack: 'Open Slack' },

    stripe: {
      open: 'Read the answer', kind: 'Answer to your question', undo: 'Nothing was changed', state: 'The answer is ready', even: true,
      q: 'Square costs about 133 dollars a month less than Stripe, mostly at the counter', why: 'You asked which one is cheaper at today\'s volume. October had 1,412 payments, 1,180 of them at the counter.',
      blocks: [
        { type: 'rows', title: null, heads: ['What was found', 'Where it was seen'], rows: [
          { mark: 'gap', claim: 'If Stripe gives a discount above 1,000 payments', proof: 'Not known. Their page does not say.' },
          { mark: 'ok', claim: 'Stripe takes 1,620.74 for October', proof: 'Its price page, on the 1,412 payments of your export.' },
          { mark: 'ok', claim: 'Square takes 1,487.29', proof: 'Its price page, on the same payments.' },
          { mark: 'ok', claim: 'Online payments cost about the same on both', proof: '232 payments, 4 dollars apart.' } ] },
        { type: 'mock', title: 'How it would look', items: [['The owner\'s daily report', 'owner'], ['A tap at the counter', 'reader']] },
        { type: 'own', text: 'Ask something else about it' },
        { type: 'folds', items: ['The whole report, 2 pages', 'What Claude read: 2 price pages and your export'] } ],
      bar: { after: '', press: 'Switch to Square', quiet: 'End the task', both: ['The answer stays readable under Done', 'Claude plans it. You read the plan first'], alt: { result: 'Ended. The answer stays under Done.', then: { mark: 'past', state: 'Answered' } } },
      result: 'Claude plans the switch to Square. The plan comes to you first.', then: { mark: 'work', state: 'Plans the switch' } },

    reminders: {
      open: 'Read it', kind: 'What you want, in Claude\'s words', undo: 'You can change it later', state: 'Is this what you want?',
      q: 'A customer gets one text message two hours before a booked bake, with a link to cancel', why: 'Is this what you want? Everything is built and judged from this page.',
      blocks: [
        { type: 'rows', title: 'What changes', rows: [ { mark: 'none', claim: 'Today a customer who forgets the bake loses it, and the bay stands empty', proof: 'After: one text two hours before, and a freed slot can be sold again.' } ] },
        { type: 'rows', title: 'It is done when', heads: ['It is done when', 'Where it comes from'], rows: [
          { mark: 'todo', claim: 'A booking made for 15:00 sends one text at 13:00', proof: 'You said: two hours before.' },
          { mark: 'todo', claim: 'The cancel link frees the slot for another customer', proof: 'The ticket. The chief answered this one for you.', act: 'Decide it myself', opts: ['Yes, it frees the slot', 'No, staff free it'] },
          { mark: 'todo', claim: 'A booking made less than two hours ahead sends no text', proof: 'Claude\'s own guess. Nobody said it.' } ] },
        { type: 'rows', title: 'Not wanted', rows: [ { mark: 'none', claim: 'An email reminder', proof: 'You said: text only.' }, { mark: 'none', claim: 'A reminder for a [[walk-in|a customer who comes without a booking]]', proof: 'Nothing is booked.' } ] },
        { type: 'rows', title: 'It also touches', rows: [ { mark: 'none', claim: 'The text message account, and its monthly cost', proof: 'About 900 texts a month.' } ] },
        { type: 'folds', items: ['What Claude read first', 'The problem, the screen and the tickets around it'] } ],
      bar: { after: 'Claude plans it and starts. You read a plan first only if a revert cannot undo it.', press: 'Yes, build this', quiet: 'Change something' },
      result: 'Agreed. Claude plans it.', expected: 'The chief\'s guess was the same.', then: { mark: 'work', state: 'Plans the change' } },

    bay: {
      open: 'See the pull request', kind: 'Pull request to merge', undo: 'A revert undoes it', state: 'Approved, not merged',
      q: 'Merge the bay on receipts into main?', why: 'The receipt names the bay of the bake. Marie approved it, and nothing else holds it.',
      target: { label: 'Merges into', name: 'main of shop', sub: 'Pull request #150. Customers see it with the next release.' },
      blocks: [
        { type: 'rows', title: 'Before it merges', rows: [
          { mark: 'ok', claim: 'Marie approved it', proof: 'After 2 remarks, both fixed.' }, { mark: 'ok', claim: 'Every check passed', proof: 'On the last commit, 12 min ago.' }, { mark: 'ok', claim: 'A receipt shows its bay', proof: 'Bay 2 under the time. No line for a walk-in.', art: 'bay' } ] },
        { type: 'folds', items: ['The diff: 3 files, +24 -9', 'The review: 2 remarks'] } ],
      bar: { need: 'Tick where it merges, then press.', after: 'SHOP-72 moves to Done, and the task ends.', press: 'Merge into main', quiet: 'Not yet', alt: { result: 'Left for tomorrow at 9:00.', then: { mark: 'aside', state: 'Until tomorrow' } } },
      result: 'Merged into main at 15:42.', then: { mark: 'past', state: 'Merged' }, noBack: 'Open GitHub' },

    // an open pull request whose words no longer say what the work does
    timer: {
      open: 'See the new words', kind: 'Pull request to update', undo: 'Others see it at once', state: 'New words for its pull request',
      q: 'Put the new title and text on pull request #147?', why: 'You asked for an end signal after it was opened. The code is on its branch, and the words still tell the old story.',
      target: { label: 'Changes', name: 'shop #147', sub: 'On GitHub, under your name. Marie is reviewing it.' },
      blocks: [ { type: 'diff', title: 'The title', sides: [['On GitHub now', '[SHOP-74] feat(bay): show a timer'], ['After', '[SHOP-74] feat(bay): count down the bake and say when it ends']] },
        { type: 'letters', title: 'The text', items: [ { head: null, body: 'The bay screen counts down the minutes left in the bake. At 0 it says Done.', side: 'One sentence is new', proof: 'The preview said Done at 0.', gap: 'The real screen in the bay was not checked.', edit: true } ] } ],
      bar: { need: 'Tick what it changes, then press.', after: 'Marie sees the new words. The review goes on.', press: 'Update the pull request', quiet: 'Leave it as it is', alt: { result: 'Left as it is. Marie reads the old words.', then: { mark: 'wait', state: 'Marie: the review' } } },
      result: 'Pull request #147 has the new words.', then: { mark: 'wait', state: 'Marie: the review' }, noBack: 'Open GitHub' },

    // a step only the person can do
    imports: {
      open: 'See your step', kind: 'A step only you can do', undo: null, state: 'Yours: export the 2025 bookings',
      q: 'Export the bookings of 2025 from the old system', why: 'Only you can sign in there. Claude imports the file as soon as it is in the shared drive.',
      blocks: [ { type: 'rows', title: 'How', rows: [ { n: 1, claim: 'Open Reports in the old system', proof: 'With your own login.' }, { n: 2, claim: 'Choose Bookings, all of 2025, as CSV', proof: 'About 3,400 rows.' }, { n: 3, claim: 'Put the file in the shared drive', proof: 'In Imports, under any name.' } ] },
        { type: 'rows', title: 'Before and after it', on: 'phone', rows: [ { mark: 'ok', claim: 'Write the importer', proof: 'It read a sample of 20 rows: 18 new customers, 2 updated.' }, { mark: 'todo', claim: 'Import them on a copy of the database', proof: 'Claude, as soon as the file is there.' } ] } ],
      bar: { after: 'Claude looks for the file, then goes on with step 3.', press: 'The file is there', quiet: 'I cannot do it', ask: 'What stands in the way?' },
      result: 'Found: 3,412 rows. Claude goes on with step 3.', then: { mark: 'work', state: 'Step 3 of 3' } },

    // bb's own card (a question or an access it asks for): the kit reads it and answers it, so it takes the same sheet
    balance: {
      open: 'See what Claude asks for', kind: 'Claude asks for access', undo: null, state: 'May it read the old till?',
      q: 'May Claude read the folder of the old till?', why: 'Gift cards sold before June are only there. Claude holds step 1 until you answer.',
      blocks: [ { type: 'choice', key: 'b', q: null, options: [ { label: 'Let it read for this task', effect: 'Until the task is done, then never again.', rec: 'step 1 opens this folder 3 more times' }, { label: 'Let it read once', effect: 'It asks again the next time.' }, { label: 'Do not let it', effect: 'Claude is told, and looks for another way.', result: 'Claude looks for another way.' } ] },
        { type: 'rows', title: 'What it would read', rows: [ { mark: 'none', claim: 'old-till/cards, 412 files', proof: 'It reads them. It cannot change them.' } ] } ],
      bar: { need: 'Until you pick, step 1 stands still.', after: 'Claude goes on at once.', press: 'Go on', name: true, quiet: null }, result: 'Claude goes on with step 1.', then: { mark: 'work', state: 'Step 1 of 2' } },

    // a small act that did a part of what was asked
    partner: {
      open: 'See what is left', kind: 'Ended, 1 of 2 not done', undo: null, state: 'The partner was not told',
      q: 'SHOP-61 is up to date, but nobody told the partner', why: 'You asked for both at 15:10. Claude found no address to write to, and never writes to someone outside by itself.',
      blocks: [ { type: 'choice', key: 'p', q: null, own: true, options: [ { label: 'Write the email for me', effect: 'The text comes back here, and you send it.', rec: 'the ticket holds every fact it needs', result: 'Claude writes it. It comes back here.' }, { label: 'Leave it', effect: 'The task ends, and says what was not done.', result: 'Ended. It stays under Done.', then: { mark: 'past', state: 'Ended, 1 of 2 done' } } ] },
        { type: 'rows', title: 'What you asked for', heads: ['What you asked for', 'What was seen'], rows: [ { mark: 'bad', claim: 'The partner knows it too', proof: 'Not done. No address was found.' }, { mark: 'ok', claim: 'SHOP-61 says why the sync is blocked', proof: 'Read back from Jira at 15:12.' } ] } ],
      bar: { need: 'Nothing happens until you pick.', after: 'Nothing is sent before you see it.', press: 'Go on', name: true, quiet: null }, result: 'Claude goes on.', then: { mark: 'work', state: 'Writes the email' } },

    // the project never said how its work reaches main: asked once, kept for every task in it
    orphans: {
      open: 'Choose how it merges', kind: 'Asked once for this project', undo: 'You can change it later', state: 'How does it reach main?',
      q: 'How does finished work in big reach main?', why: 'You accepted Drop orphan users, and it is the first task in this project. Your answer holds for every next one.',
      blocks: [ { type: 'choice', key: 'o', q: null, options: [ { label: 'By pull request', effect: 'Claude writes it. You open it, and you merge it.', rec: 'its last 20 changes came that way', result: 'Claude writes the pull request. You open it.', then: { mark: 'work', state: 'Writes its pull request' } }, { label: 'Straight to main', effect: 'It merges by itself each time you accept the work.', result: 'It merges now.', then: { mark: 'work', state: 'Goes to main' } } ] },
        { type: 'rows', title: 'Not checked', rows: [ { mark: 'gap', claim: 'The whole test run', proof: 'This project names none. Only the 2 new tests ran.' } ] } ],
      bar: { need: 'Until you pick, the work is kept and waits.', after: 'Every next task in big goes the same way.', press: 'Go on', name: true, quiet: null }, result: 'Done.', then: { mark: 'work', state: 'Goes to main' } },

    // sent on once already, and it rests again on the same step: that is a stop, never a "go on"
    weekends: {
      open: 'See where it stands', kind: 'Stopped, nobody is on it', undo: null, state: 'Stopped twice on step 1', stop: true,
      q: 'Double weekends stopped twice at the same place', why: 'Claude was sent on once already, and ends on the same words: 59 of the rules belong to a vendor, and the check fails on them.',
      blocks: [ { type: 'choice', key: 'w', q: 'What about the 59 rules of the vendor?', own: true, options: [ { label: 'Leave them out of the check', effect: 'The check reads the shop\'s own 13 rules.', rec: 'nobody here edits the vendor\'s files', result: 'Claude leaves them out and goes on.' }, { label: 'Change them too', effect: 'The next vendor update writes them again.', result: 'Claude changes them too.' } ] },
        { type: 'rows', title: 'What was seen', rows: [ { mark: 'bad', claim: 'The whole check passes', proof: '59 rules of the vendor fail it.' }, { mark: 'ok', claim: 'The shop\'s 13 rules double on a weekend', proof: 'On Saturday 21 November, rule 4 went from 8 to 16.' } ] } ],
      bar: { need: 'Nobody works on it until you pick.', after: 'Claude goes on at once.', press: 'Go on', name: true, quiet: null }, result: 'Claude goes on.', then: { mark: 'work', state: 'Step 1 of 1' } },

    clean: {
      open: 'See what happened', kind: 'Closed without a merge', undo: null, state: 'Closed, not merged', stop: true,
      q: 'Sam closed the pull request of Block bay to clean', why: 'shop #142 was closed 50 min ago. Sam wrote: "We block bays in the calendar now, see #160." Nothing of this work is on main.',
      blocks: [ { type: 'choice', key: 'c', q: null, own: true, options: [ { label: 'End the task', effect: 'Its commits stay on their branch.', rec: '#160 does the same, and it is on main', result: 'Ended. It stays under Done.', then: { mark: 'past', state: 'Ended, not merged' } }, { label: 'Open it again', effect: 'Sam and the reviewers are told, under your name.', result: 'shop #142 is open again.', then: { mark: 'wait', state: 'Sam: the review' } } ] } ],
      bar: { need: 'Nothing happens until you pick.', after: 'Nothing else changes.', press: 'Go on', name: true, quiet: null }, result: 'Done.', then: { mark: 'past', state: 'Ended' } },

    packages: {
      open: 'See what blocks it', kind: 'Approved, cannot merge', undo: null, state: 'GitHub blocks the merge',
      q: 'GitHub blocks the merge: a second approval is missing', why: 'Marie approved it and every check passed. The rule on main asks for two approvals, and nobody else was asked.',
      blocks: [ { type: 'choice', key: 'b', q: null, options: [ { label: 'Ask Julia', effect: 'Julia is told on GitHub, under your name.', rec: 'Julia reviewed this code last month', result: 'Julia is asked to review it.', then: { mark: 'wait', state: 'Julia: the review' } }, { label: 'Change the rule', effect: 'GitHub opens on the rule. Only you can change it.', result: 'GitHub is open on the rule.', then: { mark: 'wait', state: 'GitHub: the rule' } } ] } ],
      bar: { need: 'Until you pick, it cannot merge.', after: 'The merge comes to you once GitHub allows it.', press: 'Go on', name: true, quiet: null }, result: 'Done.', then: { mark: 'wait', state: 'Julia: the review' } },

    price: {
      open: 'Choose who reviews it', kind: 'Open, and nobody has it', undo: null, state: 'Who reviews it?',
      q: 'Who reviews Price on bay screen?', why: 'Its pull request is open since Monday and its checks passed. Nobody was asked to look at it.',
      blocks: [ { type: 'choice', key: 'p', q: null, options: [ { label: 'Marie', effect: 'Marie is told on GitHub, under your name.', rec: 'Marie asked for this feature', result: 'Marie is asked to review it.' }, { label: 'Julia', effect: 'Julia is told on GitHub, under your name.', result: 'Julia is asked to review it.', then: { mark: 'wait', state: 'Julia: the review' } }, { label: 'Nobody', effect: 'The merge comes to you now.', result: 'The merge comes to you.', then: { mark: 'work', state: 'Asks you to merge' } } ] } ],
      bar: { need: 'Until you pick, it waits on nobody.', after: 'The merge comes to you once it is approved.', press: 'Go on', name: true, quiet: null }, result: 'Done.', then: { mark: 'wait', state: 'Marie: the review' } },

    closures: {
      open: 'See what stopped', kind: 'Did not start', undo: null, state: 'Did not start', stop: true,
      q: 'Bay closures did not start: its workspace was left half made', why: 'bb stopped in the middle of an earlier try, and does not touch what it left.',
      blocks: [ { type: 'choice', key: 'x', q: null, options: [ { label: 'Clear it and start again', effect: 'Removes the half-made workspace, then starts.', rec: 'nothing was written in it yet' }, { label: 'End the task', effect: 'Nothing was made, so nothing is lost.', result: 'Ended. It stays under Done.', then: { mark: 'past', state: 'Ended' } } ] } ],
      bar: { need: 'Nothing runs until you pick.', after: 'The task starts at once, with its first question.', press: 'Go on', name: true, quiet: null }, result: 'Started.', then: { mark: 'work', state: 'Makes its workspace' } },
  };

  // What a task that asks nothing shows: what goes on, or who it waits for.
  const calm = {
    mainred: { mark: 'work', state: 'Its check fails, and Claude is on it', short: 'being fixed', kind: 'Fails since 13:20, being fixed', q: 'Main of shop fails its own check', why: 'A double press on Refund pays twice, in a test of the orders. The chief started a fix by itself.', foot: 'Nothing here needs you. It comes to you only if the fix fails twice.',
      blocks: [ { type: 'code', title: 'What the check printed last', text: 'FAIL test api/orders: refunds twice for a double press' }, { type: 'rows', title: 'What waits behind it', rows: [ { mark: 'wait', claim: 'Bay timer sound', proof: 'It can merge once main passes again.' }, { mark: 'wait', claim: 'Book fleet bays', proof: 'The same.' } ] } ] },
    tips: { loss: 'Claude has not saved 4 files yet. If you end it now, they are deleted. Its 2 commits stay on their branch.', mark: 'work', state: 'Checking the choices', short: 'step 2 of 3', kind: 'Step 2 of 3, for 11 min', q: 'Show the tip choices at checkout', why: 'Now: checking the four choices at phone width, for 4 min.', foot: 'Nothing here needs you. The finished work comes to you after step 3.',
      blocks: [ { type: 'rows', title: 'In this step', rows: [ { mark: 'past', claim: 'Read how the checkout draws its buttons', proof: '15:33' }, { mark: 'past', claim: 'Drew the four choices', proof: '10, 15, 20 percent and none.' }, { mark: 'work', claim: 'Checking them at phone width', proof: 'Since 15:38' }, { mark: 'work', claim: 'A helper reads the same page at 320 px', proof: 'Since 15:40' } ] },
        { type: 'rows', title: 'Decided for you', rows: [ { mark: 'chief', claim: 'The button says No tip', kind: 'Wording and labels', proof: 'Shorter than Continue without a tip.', act: 'Decide it myself', opts: ['No tip', 'Continue without a tip'] } ] },
        { type: 'rows', title: 'The 3 steps', on: 'phone', rows: [ { mark: 'ok', claim: 'Add the tip to the payment', proof: 'A payment of 20.00 with a 15 percent tip charged 23.00, in test mode.' }, { mark: 'work', claim: 'Show the tip choices at checkout', proof: 'Now' }, { mark: 'todo', claim: 'Show the tip on the receipt' } ] } ] },
    fleet: { mark: 'work', state: 'Fixing its failed checks', short: 'fixing 2 checks' }, late: { mark: 'work', state: 'Checking the finished work', short: 'being checked' }, tiers: { mark: 'work', state: 'Step 1 of 2', short: 'step 1 of 2', blocks: [ { type: 'rows', title: 'Decided for you', rows: [ { mark: 'chief', claim: 'The plan is approved: 2 steps, 14 texts', kind: 'A plan a revert can undo', proof: 'You named the exact change.', act: 'Decide it myself', opts: ['Go on with the plan', 'Stop, and show me the plan'] } ] }, { type: 'rows', title: 'The 2 steps', rows: [ { mark: 'work', claim: 'Rename the tiers in the customer app', proof: 'Now: 9 of 14 texts.' }, { mark: 'todo', claim: 'Rename them in the staff app' } ] } ] }, lobby: { mark: 'work', state: 'Two reviewers read it', short: 'being checked' }, loyalty: { mark: 'work', state: 'Step 23 of 40', short: 'step 23 of 40' },
    tv: { mark: 'wait', state: 'Julia: the review', short: 'Julia', blocks: [ { type: 'rows', title: 'Its 2 pull requests', rows: [ { mark: 'wait', claim: 'shop #131: the queue on the TV page', proof: 'Julia has it since 12:40. The checks passed.' }, { mark: 'past', claim: 'kit #40: the place in the queue', proof: 'Merged at 11:05.' } ] } ] }, sound: { mark: 'wait', state: 'GitHub: the checks', short: 'GitHub checks' }, baketime: { mark: 'wait', state: 'Backfill booking times', short: 'Backfill' }, baynames: { mark: 'wait', state: 'Staff calendar view, to land', short: 'its turn' }, slotprice: { mark: 'wait', state: 'Paused by the chief', short: 'the chief', blocks: [ { type: 'rows', title: 'Decided for you', rows: [ { mark: 'chief', claim: 'This task waits for Rebuild loyalty', kind: 'How something is built', proof: 'Both change the checkout, and would undo each other.', act: 'Decide it myself', opts: ['Keep it waiting', 'Go on now'] } ] } ] },
    sync: { mark: 'past', state: 'Done as you asked', short: '12:55' }, text: { mark: 'past', state: 'Merged at 14:58', short: '14:58' }, early: { mark: 'past', state: 'Merged at 13:58', short: '13:58' }, soaps: { mark: 'past', state: 'Answered at 13:20', short: '13:20' }, receipts: { mark: 'past', state: 'Merged at 12:31', short: '12:31' }, tabs: { mark: 'past', state: 'Ended by you', short: '12:14' },
    points: { mark: 'aside', state: 'Until Monday', short: 'until Monday' }, coupons: { mark: 'aside', state: 'Until you bring it back', short: 'by you' },
  };
  // The scenes: which tasks ask, which go on, what is over. The order is the order of the queue.
  const scenes = {
    day: { name: 'Five things wait', asks: ['refund', 'calendar', 'french', 'credits', 'report'], work: ['tips', 'fleet', 'late', 'tiers', 'lobby'], wait: ['tv', 'baynames'], aside: ['points', 'coupons'], since: '12:10', done: 6, chief: 4 },
    one: { name: 'One thing waits, the usual', asks: ['credits'], work: ['tips', 'fleet', 'late', 'lobby'], wait: ['tv', 'sound'], aside: ['points', 'coupons'], since: '13:10', done: 3, chief: 2 },
    calm: { name: 'Nothing waits', asks: [], work: ['tips', 'fleet', 'late', 'tiers', 'lobby'], wait: ['tv', 'sound'], aside: ['points', 'coupons'], since: '13:10', done: 3, chief: 2 },
    back: { name: 'Back after four hours', asks: ['calendar', 'french', 'short', 'report', 'r1'], work: ['tips', 'fleet', 'late', 'tiers', 'lobby'], wait: ['tv', 'sound', 'baynames'], aside: ['points', 'coupons'], since: '11:40', done: 3, over: ['text', 'sync', 'receipts'], chief: 7 },
    down: { name: 'visor cannot read', asks: [], work: ['tips', 'fleet', 'late', 'lobby'], wait: ['tv', 'sound'], aside: ['points', 'coupons'], since: '13:10', done: 3, chief: 2, stale: '15:31' },
    fresh: { name: 'The first day', asks: [], work: [], wait: [], aside: [], since: null, done: 0, chief: 0 },
    all: { name: 'Every kind of ask', asks: ['refund', 'slack', 'calendar', 'weekends', 'clean', 'closures', 'backfill', 'loyalty', 'balance', 'bay', 'orphans', 'packages', 'gift', 'alex', 'price', 'partner', 'french', 'imports', 'credits', 'timer', 'prices', 'hours', 'r1', 'r2', 'short', 'report', 'stripe', 'reminders'], work: ['mainred', 'tips', 'fleet', 'late', 'tiers', 'lobby'], wait: ['tv', 'sound', 'slotprice', 'baketime', 'baynames'], aside: ['points', 'coupons'], since: '12:10', done: 6, chief: 4, usage: 'Claude stops at about 16:20: the usage runs out until 18:00.' },
  };
  // threads of bb with no task: a question asked in passing. One that asks or fails stands under Needs you
  const threads = [['How are slots stored?', 'none', 'new answer'], ['Try another map', 'work', 'working']];
  // an idea is kept as it was said: nothing runs for it, and nobody judges it
  const ideas = [ { text: 'Sell a bake as a gift', from: 'You typed it on Monday' } ];
  // colleagues with no conversation yet
  const people = [ { id: 'priya', who: 'Priya', role: 'back-end developer', say: 'No conversation yet' }, { id: 'julia', who: 'Julia', role: 'front-end developer', say: 'No conversation yet' } ];
  const over = [ ['text', 'Merged', '14:58'], ['early', 'Merged', '13:58'], ['soaps', 'Answered', '13:20'], ['sync', 'Done as you asked', '12:55'], ['receipts', 'Merged', '12:31'], ['tabs', 'Ended by you', '12:14'] ];
  const chief = [
    { task: 'report', claim: 'Fix double bookings: the next free slot moves in steps of 30 minutes', kind: 'How something is built', proof: 'The form offers a slot every 30 minutes.', opts: ['Every 30 minutes', 'Every 15 minutes', 'The minute the bake before it ends'] },
    { task: 'tiers', claim: 'Rename loyalty tiers: the plan is approved', kind: 'A plan a revert can undo', proof: 'You named the exact change.', opts: ['Go on with the plan', 'Stop, and show me the plan'] },
    { task: 'tips', claim: 'Add tips at checkout: the button says No tip', kind: 'Wording and labels', proof: 'Shorter than Continue without a tip.', opts: ['No tip', 'Continue without a tip'] },
    { task: 'short', claim: 'Fix receipt rounding: half a cent goes up', kind: 'How something is built', proof: 'The card company\'s own rule.', opts: ['Up', 'Down'] },
    { task: 'fleet', claim: 'Book fleet bays: two bays are held for 10 minutes', kind: 'How something is built', proof: 'As long as one bay is held today.', opts: ['10 minutes', '5 minutes'] },
    { task: 'late', claim: 'Fix late bookings: the plan is approved', kind: 'A plan a revert can undo', proof: 'It changes one file.', opts: ['Go on with the plan', 'Stop, and show me the plan'] },
    { task: 'lobby', claim: 'Dark theme for lobby TV: the title stays white', kind: 'Wording and labels', proof: 'It reads best at 5 metres.', opts: ['White', 'Amber'] } ];
  const kinds = [ // Decisions: how each kind of ask went in 40 days, and who takes it now.
    { name: 'Finished work, nothing missing', n: 47, same: 47, who: 'you', offer: true }, { name: 'Wording and labels', n: 38, same: 36, who: 'chief' }, { name: 'A plan a revert can undo', n: 31, same: 31, who: 'chief' }, { name: 'How something is built', n: 64, same: 63, who: 'chief' },
    { name: 'What a feature means', n: 29, same: 17, who: 'you' }, { name: 'Finished work with a gap', n: 9, same: 4, who: 'you' }, { name: 'Money, messages, live systems', n: 22, same: 21, who: 'always' } ];
  const record = [
    { q: 'Which receipt shows the bakes left?', a: 'Only the email. The printer goes away in March.', who: 'You', at: '15:20', task: 'Credits on receipts', hit: true, offered: ['Only the email', 'The printed one too'] }, { q: 'Accept the fix for early bookings?', a: 'Accepted', who: 'You', at: '13:52', task: 'Fix early bookings', hit: true },
    { q: 'Do customers on the old Platinum tier become Gold?', a: 'Yes, and they keep their points.', who: 'You', at: '11:40', task: 'Rename loyalty tiers', hit: false, guess: 'Silver' }, { q: 'Which way does half a cent go?', a: 'Up', who: 'The chief', at: '11:05', task: 'Fix receipt rounding', why: 'The card company\'s own rule.', offered: ['Up', 'Down'] },
    { q: 'Where does the tip stand on the receipt?', a: 'Under the total', who: 'The chief', at: '10:52', task: 'Add tips at checkout', over: 'You changed it at 11:02: on a line of its own.', offered: ['Under the total', 'On a line of its own'] },
    { q: 'Can a customer cancel from the reminder?', a: 'Yes, with a link that frees the slot.', who: 'The chief', at: 'yesterday', task: 'Booking reminders', why: 'The ticket asks for it.' }, { q: 'How long before the bake does the reminder go?', a: 'Two hours', who: 'You', at: 'yesterday', task: 'Booking reminders', hit: true } ];
  const reviews = [ // Pull requests of colleagues that ask for the user's review.
    { id: 'r1', each: ['Send', 'comment', 'comments'], title: 'Refuse a second refund', where: 'shop #158, by Sam', open: 'Read the review', state: 'Review for Sam: 1 thing to fix', mark: 'you', age: 90, kind: 'Review to send', undo: 'Others see it at once', q: 'Ask Sam to fix one thing before it merges?', why: 'It stops a refund from being paid twice. A mistake here pays money out, and a revert does not bring it back.',
      target: { label: 'Goes to', name: 'shop #158', sub: 'On GitHub, under your name.' },
      blocks: [
        { type: 'letters', items: [ { head: 'Must change', body: 'A Stripe timeout here leaves the refund in "pending" for good: nothing tries it again. Try once more on a timeout, or mark it failed.', side: 'RefundService.ts, line 118', proof: 'Read in the code, and tried with a slow answer.' }, { head: 'Should change', body: 'No test covers a second refund of the same charge. The whole fix rests on it.', side: 'RefundRepository.ts, line 42', proof: '14 tests pass, none of them on this case.' }, { head: 'A question', body: 'Is the Stripe id ever empty before Stripe answers? The rule allows many empty ones.', side: 'The migration, line 7', proof: 'Only read in the code, not run.' } ] },
        { type: 'letters', title: 'What Sam reads first', items: [ { head: null, body: 'The refund flow reads well, and the unique Stripe id closes the double refund. One thing must change first: the timeout.', side: 'Not an approval', proof: 'A comment that must change holds it back.', edit: true } ] },
        { type: 'rows', title: 'What was read', rows: [ { mark: 'gap', claim: 'The finance export, which reads refunds', proof: 'Not checked. Nobody opened it.' }, { mark: 'ok', claim: 'A refund asked twice is paid once', proof: 'Read in the code, and run.' }, { mark: 'ok', claim: 'The migration goes both ways', proof: 'Run on a copy.' } ] }, { type: 'folds', items: ['The diff: 5 files, +182 -40'] } ],
      bar: { need: 'Tick where it goes, then press.', after: 'Sam gets them at once, and the pull request waits for the fix.', press: 'Send the review', quiet: 'Change it', ask: 'What should the review say?' }, result: 'Sent to Sam at 15:42.', then: { mark: 'wait', state: 'Sam: the fix' }, noBack: 'Open GitHub' },
    { id: 'r2', title: 'Hide a cancelled booking', where: 'shop #156, by Priya', open: 'Read the review', state: 'Review for Priya: approve it', mark: 'you', age: 14, kind: 'Review to send', undo: 'Others see it at once', q: 'Approve this pull request of Priya?', why: 'Staff wait for a customer who cancelled, as the calendar still shows the booking. It now hides it. A revert undoes a mistake.',
      target: { label: 'Goes to', name: 'shop #156', sub: 'On GitHub, under your name.' },
      blocks: [ { type: 'rows', title: 'What was read', rows: [ { mark: 'gap', claim: 'How the bay screen shows it', proof: 'Not checked. Only staff would see it.' }, { mark: 'ok', claim: 'A cancelled booking leaves the calendar', proof: 'Run on a copy: 3 of 3 went.' }, { mark: 'ok', claim: 'A booking that moved still shows', proof: 'Read in the code, and run.' } ] },
        { type: 'letters', title: 'What Priya reads', items: [ { head: null, body: 'Reads well. I did not look at the bay screen.', side: 'An approval', proof: 'With no comment on a line.', edit: true } ] }, { type: 'folds', items: ['The diff: 2 files, +18 -3'] } ],
      bar: { need: 'Tick where it goes, then press.', after: 'Priya can merge it.', press: 'Approve it', quiet: 'Only comment', ask: 'What should the comment say?' }, result: 'Approved at 15:42.', then: { mark: 'past', state: 'Approved' }, noBack: 'Open GitHub',
      about: ['Staff wait for a customer who cancelled, as the calendar still shows the booking.', 'It hides a cancelled booking.', 'Staff who open the day calendar.', 'A revert undoes a mistake'] },
    { id: 'r3', title: 'New staff navigation', where: 'staff-app #77, by Sam', state: 'Sam: the fix', mark: 'wait', age: 1300, about: ['Staff need four presses to reach the bays.', 'It puts the bays, the day and the till in one row.', 'Every staff member, on every screen.', 'A revert undoes a mistake'] } ];
  reviews[0].about = ['A refund can be paid twice when the customer presses Refund again while the first one runs.', 'It adds a refunds table with a unique Stripe id, so a second refund is refused.', 'Every customer who pays by card.', 'A revert does not undo a mistake'];
  const sent = [['Print the opening hours on the receipt', 'approved'], ['Send the receipt by SMS', 'approved'], ['Read the bay sensors over MQTT', '3 comments'], ['Bump the dependencies', 'approved']];
  const talks = [ { id: 'alex', who: 'Alex', role: 'QA', say: 'since we can\'t buy on staging...', age: 37, posts: [ { me: true, text: 'Salut Alex, as-tu un compte de test sur staging?', at: '11:40', went: 'From Gift cards at the till' }, { text: 'oui, je te l\'envoie', at: '12:20', went: 'To Gift cards at the till' }, { text: 'since we can\'t buy on staging ca va etre difficile', at: '15:05', went: 'To Gift cards at the till. It holds step 2.' } ] }, { id: 'marie', who: 'Marie', role: 'product owner', say: 'the new tier names are good for me', age: 45, posts: [ { me: true, text: 'Bronze, Silver et Gold: ça te va pour les nouveaux noms?', at: '14:20', went: 'From Rename loyalty tiers' }, { text: 'the new tier names are good for me', at: '14:57', went: 'To Rename loyalty tiers' } ] }, { id: 'sam', who: 'Sam', role: 'back-end developer', say: 'You: Lunch Thursday?', age: 220, posts: [ { me: true, text: 'Lunch Thursday?', at: '12:02', went: 'Written by you' } ] }, { id: 'hannah', who: 'Hannah', role: 'designer', say: 'Merci, I see it now.', age: 1500, posts: [ { me: true, text: 'Le calendrier est sur staging, tu peux le voir.', at: 'yesterday, 14:10', went: 'From Staff calendar view' }, { text: 'Merci, I see it now.', at: 'yesterday, 14:42', went: 'To Staff calendar view' } ] } ];
  ask.r1 = reviews[0]; ask.r2 = reviews[1];
  window.DESIGN = { ask, calm, scenes, tasks, over, threads, ideas, people, chief, kinds, record, reviews, sent, talks, T: (id) => tasks[id] };
})();
