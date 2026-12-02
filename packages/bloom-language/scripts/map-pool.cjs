/**
 * `items` mapped by `work(item, index)`, at most `limit` running at a time.
 * The results are in the order of `items`, whatever order the work finishes
 * in; the first rejection rejects the whole (nothing new starts after it).
 * CommonJS so the script (ESM) and its jest test both load it as it is.
 */
async function mapPool(items, limit, work) {
  const results = new Array(items.length);
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < items.length) {
      const index = next++;
      try {
        results[index] = await work(items[index], index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
}

module.exports = { mapPool };
