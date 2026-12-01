# Cloud Memory Sweeper

I want to create a fully functional windows 10/11 app that scans photos (multiple types) and video (various types) held in the users Onedrive iCloud and Google Photos This app finds duplicates (either exact matches or visually similar), compiles these matches into groups for review by the user.  These groups will have the best file highlighted in green as the one to keep while still listing the others highlighted in red for deletion.  In this stage the user will have the chance for final review and choose what to delete and what to keep OR also be given the option to delete the entire group.  The scanning and compiling function should be fast and effective.  The UI should be modern and visually captivating.  Showing high quality previews of the photos and thumbnails of the videos.  The videos in review should also be playable to aid the user in the decision of keep or delete.  So...you, as me lead app designer, should aim for high quality, fluid design, and use your best judgement to make this app easy to use.  Do not over complicate it.  Make this app nearly automated, leaving the user with only to give access to their cloud account, give the app permission to sort the duplicates or groups, review what the app has compiled, make any changes, and finally confirm the deletions.  Once the delete button is chosen, a popup for final confirmation should appear for one more chance to confirm or cancel (in the case of accidental touch).  If confirmation is given then all deleted files are to be moved to the Trash bin of the Cloud sservice.  Remember...modern, high quality UI, with emphasis on fast functionality and ease of use to the consumer.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/4ffcd49f-1791-48c2-930c-c3edd3a1a436).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
