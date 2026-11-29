const express = require("express");

const app = express();
const port = process.env.PORT || 3000;

app.set("view engine", "hbs");

app.use(express.static("public"));
app.use(express.urlencoded({ extended: false }));

// Show the home page.
app.get("/", function(req, res) {
    res.render("index", {
        title: "Campus Animal Tracker"
    });
});

// Start the Express server.
app.listen(port, function() {
    console.log("Server running on port " + port);
});