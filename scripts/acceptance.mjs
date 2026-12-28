// Run via python -m scripts.acceptance on a disposable local server.
import fs from "node:fs";
import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  const ticket = fs.readFileSync(0, "utf8");
  await page.goto("http://127.0.0.1:8181/#launch=" + ticket);
  await journey(page);
} finally {
  await browser.close();
}

async function journey(p) {
  const out = "outputs/refinement/",
    fixture = process.argv[2] + "/";
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("console", (e) => {
    if (e.type() === "error" && !e.text().includes("Failed to load resource"))
      errors.push(e.type());
  });
  p.setDefaultTimeout(6000);
  const btn = (name) => p.getByRole("button", { name, exact: true }),
    click = async (name) => {
      await btn(name).click();
    },
    seen = (t, timeout = 6000) =>
      p
        .getByText(t, { exact: false })
        .filter({ visible: true })
        .first()
        .waitFor({ timeout }),
    shot = async (name) => {
      await p.waitForTimeout(300);
      await p.screenshot({ path: out + name + ".png", fullPage: true });
    };
  const benchmark = async (n) => {
    await click("Challenge Benchmark");
    await click("Run benchmark");
    await p
      .locator("main:visible .count strong")
      .filter({ hasText: new RegExp("^" + n + "$") })
      .waitFor();
    console.log("benchmark", n);
  };
  const files = ["patients", "conditions", "medications", "observations"].map(
    (n) => ({
      name: n + ".csv",
      mimeType: "text/csv",
      buffer: fs.readFileSync(fixture + n + ".csv"),
    }),
  );
  async function processData(shift) {
    await p.getByLabel(/I confirm these/).check();
    await click("Validate files");
    await p.getByLabel("Protect patient dates").setChecked(shift);
    await click("Process dataset");
    await btn("Use processed dataset").waitFor({ timeout: 110000 });
    await click("Use processed dataset");
    await seen("Source records");
  }
  async function sample(shift) {
    await click("Import Data");
    await click("Supplied sample dataset");
    await processData(shift);
    await seen("1,891,032");
    await seen("1,249 rejected");
    console.log("processed sample", shift);
  }
  await seen("Sample dataset available");
  await p.keyboard.press("Tab");
  assert(
    await p.evaluate(() => document.activeElement.matches(":focus-visible")),
  );
  await shot("home");
  await click("Explore the supplied sample dataset");
  assert(await btn("Validate files").isDisabled());
  await click("Select four CSV files");
  const input = p.locator("input[type=file]");
  await input.setInputFiles(files.slice(1));
  await seen("Missing");
  await input.setInputFiles([
    ...files,
    { name: "other.csv", mimeType: "text/csv", buffer: Buffer.from("x") },
  ]);
  await seen("Unexpected filename");
  await input.setInputFiles([...files, files[0]]);
  await seen("Duplicate file selection");
  await input.setInputFiles([
    { name: "patients.csv", mimeType: "text/csv", buffer: Buffer.from("Id\n") },
    ...files.slice(1),
  ]);
  await p.getByLabel(/I confirm these/).check();
  await click("Validate files");
  await seen("patients.csv needs");
  await input.setInputFiles(files);
  await shot("import");
  await processData(false);
  await benchmark(10);
  await click("Import Data");
  await click("Select four CSV files");
  await input.setInputFiles([
    {
      name: "patients.csv",
      mimeType: "text/csv",
      buffer: Buffer.from('Id,BIRTHDATE,DEATHDATE\n"broken'),
    },
    ...files.slice(1),
  ]);
  await p.getByLabel(/I confirm these/).check();
  await click("Validate files");
  await click("Process dataset");
  await seen("The active dataset is unchanged");
  await benchmark(10);
  await sample(false);
  await shot("quality");
  await click("Analyze measurements");
  const group = p.getByLabel("Inspect measurement group");
  await group.waitFor({ timeout: 120000 });
  await group.selectOption({ index: 1 });
  await seen("0 records modified");
  await shot("analysis");
  console.log("ML", await group.locator("option").count());
  await benchmark(66);
  await p.getByText("Explain calculation", { exact: true }).click();
  await shot("benchmark");
  const receipt = p.waitForEvent("download");
  await click("Export research receipt");
  const file = await receipt;
  const result = JSON.parse(fs.readFileSync(await file.path()));
  assert.equal(result.result.patient_count, 66);
  await click("Research Explorer");
  await seen("External AI is not configured");
  await shot("explorer");
  const ask = p.getByPlaceholder("How many patients have type 2 diabetes?");
  await ask.fill("How many patients feel better?");
  await click("Interpret locally");
  await seen("Feeling better is not a recorded outcome");
  let submissions = 0;
  p.on("request", (r) => {
    if (r.url().endsWith("/query")) submissions++;
  });
  async function reviewedCount(expected) {
    const prior = submissions;
    await click("Interpret locally");
    await btn("Run query").waitFor();
    assert.equal(submissions, prior);
    if ((await ask.inputValue()).includes("type prediabetes")) {
      await seen("Did you mean a recorded diagnosis");
      await shot("suggestion");
    }
    assert(
      !/44054006|15777000|4548-4/.test(
        await p.locator(".definition").innerText(),
      ),
    );
    await click("Run query");
    if (expected === null) {
      await seen(
        "Result hidden for privacy. This question matches a group smaller than the minimum permitted size.",
      );
      assert.equal(await p.locator(".definition .count").count(), 0);
    } else {
      const count = p.locator(".definition .count strong");
      await count.waitFor();
      assert.equal(await count.innerText(), expected.toLocaleString("en-US"));
    }
    assert.equal(submissions, prior + 1);
    console.log("reviewed", expected);
  }
  const expected = [382, 1516, 215, 1356, 99, 66, 68, null, 64, 1667];
  for (let i = 0; i < expected.length; i++) {
    if (i === 4) await p.getByText("More examples", { exact: true }).click();
    await p.locator(".examples button").nth(i).click();
    await reviewedCount(expected[i]);
    if (i === 0) {
      await shot("diagnosis");
      const download = p.waitForEvent("download");
      await click("Download receipt");
      assert.equal(
        JSON.parse(fs.readFileSync(await (await download).path())).result
          .patient_count,
        382,
      );
    }
  }
  await p.getByText("More examples", { exact: true }).click();
  for (const [phrase, n] of [
    ["Count patients diagnosed with prediabetes.", 1516],
    ["Number of patients with type 2 diabetes.", 382],
    ["How many patients take metformin?", 215],
    ["How many patients have an HbA1c above 6%?", 1356],
    ["How many patients have type prediabetes?", 1516],
  ]) {
    await ask.fill(phrase);
    assert.equal(await p.locator(".definition").count(), 0);
    await reviewedCount(n);
  }
  await seen("Based on a recorded diagnosis");
  await shot("prediabetes");
  await p.setViewportSize({ width: 390, height: 850 });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    0,
  );
  await shot("mobile-review");
  await p.setViewportSize({ width: 1280, height: 850 });
  await click("Edit filters");
  await click("Run query");
  await seen("Qualifying patients");
  assert.equal(
    (await p.locator(".released .display").innerText()).trim(),
    "1,516",
  );
  await click("Clear filters");
  await p.getByText("Search the clinical catalog", { exact: true }).click();
  await p.getByLabel("Code or clinical term").fill("HbA1c");
  await click("Search catalog");
  await click("Hemoglobin A1c");
  await p.getByLabel("Operator", { exact: true }).selectOption({ label: ">" });
  await p.getByPlaceholder("e.g. 5.7").fill("6");
  await p.getByText("Advanced filters", { exact: true }).click();
  await p.getByLabel("Minimum observations").fill("2");
  await click("Run query");
  await seen("Qualifying patients");
  await shot("manual");
  const manual = p.waitForEvent("download");
  await click("Recompute and download receipt");
  assert.equal(
    JSON.parse(fs.readFileSync(await (await manual).path())).result
      .patient_count,
    1308,
  );
  await p.getByText("Run example studies", { exact: true }).click();
  await click("Privacy Block (< 10)");
  await seen("Result hidden for privacy");
  await click("Privacy & Safety");
  await click("Run Safety Tests");
  await seen("No identifiers found");
  assert.equal(await p.getByText("Passed", { exact: true }).count(), 5);
  await click("Step 3: Subtract A − B");
  await seen("Subtraction reveals");
  await shot("safety");
  await click("Overlap restriction");
  await seen("withholds Query B");
  console.log("safety passed");
  for (let width of [1024, 390]) {
    await p.setViewportSize({ width, height: 850 });
    for (let name of [
      "Home",
      "Import Data",
      "Data Quality",
      "Challenge Benchmark",
      "Research Explorer",
      "Privacy & Safety",
    ]) {
      await click(name);
      await p.waitForTimeout(100);
      const over = await p.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      assert.equal(over, 0, name + " overflow at " + width);
      if (width === 390) await shot("mobile-" + name.split(" ")[0]);
    }
  }
  await p.setViewportSize({ width: 1280, height: 850 });
  await sample(true);
  await benchmark(66);
  await seen("Original 66");
  await shot("comparison");
  assert.equal(
    await p.evaluate(
      async (id) =>
        (
          await fetch("/research/receipt", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-ClinQuery-Run": id,
            },
            body: "{}",
          })
        ).status,
      result.dataset_run_id,
    ),
    409,
  );
  await click("Data Quality");
  await btn("Analyze measurements").waitFor();
  await click("Privacy & Safety");
  await p.context().setOffline(true);
  await click("Run Safety Tests");
  await seen("Reconnect");
  await p.context().setOffline(false);
  await click("Reconnect");
  await seen("Run Safety Tests");
  assert.deepEqual(errors, []);
  console.log("journey complete");
}
