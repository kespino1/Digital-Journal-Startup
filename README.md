# Digital Journal

Digital Journal is a CS 546 Web Programming project by Katherine Espinoza, Samee Chandra, Quinn Gainey, and Josephine Choong. Users can create journal books and customize their pages with text, images, and drawings.

## Run locally

1. Install Node.js 24 LTS and MongoDB Community Server.
2. Start MongoDB. The app connects to `mongodb://localhost:27017/` and uses the `Digital_Journal` database.
3. Open a terminal in the project folder containing `package.json` and run:

   ```sh
   npm install --no-package-lock
   npm run seed
   npm start
   ```

4. Open [localhost:3000](http://localhost:3000). Create an account to add your own test data. This branch starts with an empty database on a fresh MongoDB installation.

Keep the app running while you use it. Before running a different branch or a pull that changes server code, stop the running app with **Ctrl+C**, then run `npm start` again. If you suspended the app with **Ctrl+Z**, run `fg` before pressing **Ctrl+C**. If the home page opens but sign-in or journal actions fail, check that MongoDB is running on port 27017. If npm start reports that port 3000 is already in use, stop the other local server before starting this one.

## Test the main workflow

1. Create an account, sign in, and choose **My Journals → Create a journal**. Create a private journal.
2. Open the journal and choose **New page**. Highlight text before changing its font, size, color, bold, or italic. You can use Ctrl or Command + B and + I. Upload a PNG or JPEG up to 256 KB, or add a sketch. Save and view the page, then open **Edit page** to change it.
3. Add a second page and use **Reorder pages** to drag pages into a new order or move them with the arrows on the right. Save the order, then sign out and back in to verify that the pages and their order are still there.
4. Open the gear, expand **Security**, set **Visibility** to **Public**, and save. In another browser profile or a private window, sign in with a second account, open the journal URL, and post a comment. The comment list updates without a page reload.
5. As the owner, switch the journal to **Private** and verify that comments are hidden. Switch it back to **Public** and confirm that the previous comments reappear.
6. While the journal is public, set **Comments** to **Private** in **Security**. Verify viewers can still read the journal and that the comment section returns when **Comments** is set back to **Public**.
7. As the owner, use **Delete comment** beside a comment and verify that it disappears. Refresh as the second account to verify that the deletion persisted and that the viewer has no delete control.

## Data and access

The Express app renders Handlebars views and stores data in MongoDB. The `users` collection stores accounts and bcrypt password hashes. The `journals` collection stores each book's owner, visibility, and comments. The `pages` collection stores page content, formatting, media, and a reference to its parent journal.

Owners can manage their journals and pages. Signed-in readers can view public journals and post when comments are public. Making a journal private or closing comments hides existing comments and stops new posts. When the journal and its comments are both public again, the saved comments reappear.
