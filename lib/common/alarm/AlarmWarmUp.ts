import { Duration } from "aws-cdk-lib";

/**
 * Warm-up for a newly created alarm.
 *
 * A warm-up period keeps a newly created alarm in INSUFFICIENT_DATA, without performing alarm
 * actions, until the period ends or enough metric data is available. Warm-up applies once, when the
 * alarm is created; changing the configuration while the alarm is still warming up changes or ends
 * the warm-up, and changing it after the warm-up has ended does not start a new one.
 *
 * Its fields match aws-cdk-lib's `AlarmWarmUpConfiguration` (aws-cdk-lib 2.279.0 and later).
 *
 * @see https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarm-warm-up.html
 */
export interface AlarmWarmUpProps {
  /**
   * How long the alarm stays in warm-up after it is created, between 1 minute and 2 days.
   */
  readonly warmUpPeriod: Duration;

  /**
   * Whether the alarm waits for the whole warm-up period before it starts evaluating, even if
   * enough metric data arrives sooner.
   *
   * @default - CloudWatch default (the alarm starts evaluating once it has enough data)
   */
  readonly onlyStartEvaluatingAfterWarmUpPeriodEnds?: boolean;
}
