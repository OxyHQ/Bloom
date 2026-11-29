//! One job per item on a fixed set of scoped threads, results in item order.

use std::sync::Mutex;

/// `work` applied to every item on up to `jobs` threads; each thread takes
/// the next item as it finishes one, so a slow file never idles the rest.
pub fn map<T: Sync, R: Send>(items: &[T], jobs: usize, work: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let jobs = jobs.clamp(1, items.len().max(1));
    if jobs == 1 {
        return items.iter().map(work).collect();
    }
    use rayon::prelude::*;
    // Each thread's caches (the TS files and module signatures it read) are kept from one call to
    // the next, as the pool's threads live as long as the process: the interface pass and the
    // compile pass read the standard library once per thread, not once per pass.
    let work = &work;
    pool(jobs).install(|| items.par_iter().with_max_len(1).map(work).collect())
}

/// The pool of `jobs` threads, made once for each size asked.
fn pool(jobs: usize) -> std::sync::Arc<rayon::ThreadPool> {
    static POOLS: Mutex<Vec<(usize, std::sync::Arc<rayon::ThreadPool>)>> = Mutex::new(Vec::new());
    let mut pools = POOLS.lock().expect("the pools");
    if let Some((_, pool)) = pools.iter().find(|(n, _)| *n == jobs) {
        return pool.clone();
    }
    let pool = std::sync::Arc::new(
        rayon::ThreadPoolBuilder::new()
            .num_threads(jobs)
            // The checker recurses deep on a long file: a main thread's stack.
            .stack_size(8 * 1024 * 1024)
            .build()
            .expect("a thread pool"),
    );
    pools.push((jobs, pool.clone()));
    pool
}

#[cfg(test)]
mod tests {
    #[test]
    fn keeps_item_order() {
        let items: Vec<u32> = (0..100).collect();
        assert_eq!(super::map(&items, 4, |n| n * 2), items.iter().map(|n| n * 2).collect::<Vec<_>>());
    }
}
