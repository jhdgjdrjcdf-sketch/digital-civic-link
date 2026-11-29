
use std::os::raw::c_double;

unsafe extern "C" {
    fn dcl_mastery_mean_score(
        scores: *const c_double,
        count: usize,
    ) -> c_double;

    fn dcl_mastery_level(score: c_double) -> i32;
}

pub fn calculate_mastery(scores: &[f64]) -> (f64, i32) {
    if scores.is_empty() {
        return (0.0, -1);
    }

    let mean = unsafe {
        dcl_mastery_mean_score(
            scores.as_ptr(),
            scores.len(),
        )
    };

    let level = unsafe {
        dcl_mastery_level(mean)
    };

    (mean, level)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calculates_average() {
        let (mean, level) = calculate_mastery(&[80.0, 100.0]);

        assert_eq!(mean, 90.0);
        assert_eq!(level, 3);
    }

    #[test]
    fn handles_empty_scores() {
        let (mean, level) = calculate_mastery(&[]);

        assert_eq!(mean, 0.0);
        assert_eq!(level, -1);
    }
}
