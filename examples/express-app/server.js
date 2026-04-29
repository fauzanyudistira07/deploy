const express = require("express");

const app = express();
const port = Number(process.env.PORT || 3000);

app.get("/", (_req, res) => {
  res.send("Sample Express app is running.");
});

app.listen(port, () => {
  console.log(`Express sample listening on port ${port}`);
});
