# Automate a boring job: the seven questions

Answer these before you write any code. If you can fill the last column, you can build it.

| | Question | Camera workshop | Event planner | **Yours** |
|---|---|---|---|---|
| 1 | **The job.** What gets carried, from where to where, how many times a week? | A part request to three suppliers, prices back | A date to twelve venues, offers back | |
| 2 | **The question.** What is written in one line of the table? | Camera, part | Date, guests, city | |
| 3 | **The wait.** Who is waiting, and what do you tell them? | Front desk: "searching" | The client: "tomorrow morning" | |
| 4 | **The failure.** How long is too long? Who is called after the third time? | 90 seconds, the front desk | One day, the planner | |
| 5 | **The doors.** Who has the answer, and how are you allowed to ask? | An API, a page (with permission), an emailed list | Two booking systems, ten email addresses | |
| 6 | **The language.** What makes two answers the same thing? What do you show when unsure? | Model and version; "probable" if the version is missing | Price per room or per guest; marked if unclear | |
| 7 | **The hand.** Which step always belongs to a person? | Ordering | Signing the contract | |

## Two more, to put it to work

| | Question | Camera workshop | Event planner | **Yours** |
|---|---|---|---|---|
| 8 | **The wake-up.** How long can the answer wait, and what catches it if the first call is missed? | Minutes: a bell, and a slow round behind it | A day: a clock, twice a day | |
| 9 | **The home.** If this stops tonight, who notices, and what starts it again? | One small server that restarts the worker | The planner's own computer | |

How to do each of them: [DEPLOY.md](DEPLOY.md).

## Is it worth building?

Times per week × minutes each time = minutes you could get back. Compare a few months of that with the time to build it **and** to look after it. Once a week for five minutes is not worth it.

## Building it for someone else

1. **Watch for an hour.** Do not ask what they want to automate. Note everything they copy from one place to another.
2. **Fill the seven answers together.** Questions 6 and 7 are where they know things you don't.
3. **Get permission for every door**, in writing.
4. **Build one door first.** Run it beside the manual way for a week and compare the answers.
5. **Agree on care before the price.** Pages change and logins expire. Decide who fixes it and what that costs.
6. **Keep the button.** Remove it only if they ask.

## From the answers to the code

| Your answer | File |
|---|---|
| 2. The question | `schema.sql` |
| 3. The wait | `web.mjs`, `page.html` |
| 4. The failure | `queue.mjs` (the loan and the attempts) |
| 5. The doors | `doors.mjs`: **start here** |
| 6. The language | `match.mjs` |
| 7. The hand | the orders part of `web.mjs` |

Slow doors, such as people answering email, need one more step: send the question, finish the job, and start a new job when the reply arrives. Don't keep a worker waiting for a day.
