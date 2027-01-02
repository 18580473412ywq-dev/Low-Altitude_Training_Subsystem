module.exports = async (page) => {
  await page.click("#baseline");
  if (await page.isVisible("#planConfirm")) await page.click("#planConfirm");
};
