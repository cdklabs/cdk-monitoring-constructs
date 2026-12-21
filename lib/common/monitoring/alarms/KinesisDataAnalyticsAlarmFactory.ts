import {
  ComparisonOperator,
  TreatMissingData,
} from "aws-cdk-lib/aws-cloudwatch";

import {
  ErrorAlarmFactory,
  ErrorCountThreshold,
  ErrorRateThreshold,
  ErrorType,
} from "./ErrorAlarmFactory";
import { MaxIteratorAgeThreshold } from "./KinesisAlarmFactory";
import { AlarmFactory, CustomAlarmThreshold } from "../../alarm";
import { MetricWithAlarmSupport } from "../../metric";

export interface MaxDowntimeThreshold extends CustomAlarmThreshold {
  readonly maxDowntimeInMillis: number;
}

export interface FullRestartCountThreshold extends CustomAlarmThreshold {
  readonly maxFullRestartCount: number;
}

export interface MaxBackPressuredTimeMsPerSecondThreshold
  extends CustomAlarmThreshold {
  readonly maxBackPressuredTimeMsPerSecond: number;
}

export class KinesisDataAnalyticsAlarmFactory {
  protected readonly alarmFactory: AlarmFactory;
  protected readonly errorAlarmFactory: ErrorAlarmFactory;

  constructor(alarmFactory: AlarmFactory) {
    this.alarmFactory = alarmFactory;
    this.errorAlarmFactory = new ErrorAlarmFactory(alarmFactory);
  }

  addDowntimeAlarm(
    metric: MetricWithAlarmSupport,
    props: MaxDowntimeThreshold,
    disambiguator?: string,
  ) {
    return this.alarmFactory.addAlarm(metric, {
      treatMissingData:
        props.treatMissingDataOverride ?? TreatMissingData.BREACHING,
      comparisonOperator:
        props.comparisonOperatorOverride ??
        ComparisonOperator.GREATER_THAN_THRESHOLD,
      ...props,
      disambiguator,
      threshold: props.maxDowntimeInMillis,
      alarmNameSuffix: "Downtime",
      alarmDescription: "Application has too much downtime",
      // we will dedupe any kind of message count issue to the same ticket
      alarmDedupeStringSuffix: "KDADowntimeAlarm",
    });
  }

  addFullRestartAlarm(
    metric: MetricWithAlarmSupport,
    props: FullRestartCountThreshold,
    disambiguator?: string,
  ) {
    return this.alarmFactory.addAlarm(metric, {
      treatMissingData:
        props.treatMissingDataOverride ?? TreatMissingData.BREACHING,
      comparisonOperator:
        props.comparisonOperatorOverride ??
        ComparisonOperator.GREATER_THAN_THRESHOLD,
      ...props,
      disambiguator,
      threshold: props.maxFullRestartCount,
      alarmNameSuffix: "FullRestart",
      alarmDescription: "Last submitted job is restarting more than usual",
      alarmDedupeStringSuffix: "KDAFullRestartAlarm",
    });
  }

  addFullRestartRateAlarm(
    metric: MetricWithAlarmSupport,
    props: ErrorRateThreshold,
    disambiguator?: string,
  ) {
    return this.alarmFactory.addAlarm(metric, {
      treatMissingData:
        props.treatMissingDataOverride ?? TreatMissingData.BREACHING,
      comparisonOperator:
        props.comparisonOperatorOverride ??
        ComparisonOperator.GREATER_THAN_THRESHOLD,
      ...props,
      disambiguator,
      threshold: props.maxErrorRate,
      alarmNameSuffix: "FullRestartRate",
      alarmDescription: "Full restart rate is too high",
      alarmDedupeStringSuffix: "KDAFullRestartRateAlarm",
    });
  }

  addBackPressuredTimeMsPerSecondAlarm(
    metric: MetricWithAlarmSupport,
    props: MaxBackPressuredTimeMsPerSecondThreshold,
    disambiguator?: string,
  ) {
    return this.alarmFactory.addAlarm(metric, {
      treatMissingData:
        props.treatMissingDataOverride ?? TreatMissingData.NOT_BREACHING,
      comparisonOperator:
        props.comparisonOperatorOverride ??
        ComparisonOperator.GREATER_THAN_THRESHOLD,
      ...props,
      disambiguator,
      threshold: props.maxBackPressuredTimeMsPerSecond,
      alarmNameSuffix: "BackPressuredTime",
      alarmDescription: "Application back pressure has exceeded thresholds",
      alarmDedupeStringSuffix: "KDABackPressuredTimeAlarm",
    });
  }

  /**
   * Each call creates one Metrics Insights alarm. CloudWatch allows at most 200 per account and Region
   * (not adjustable), and each severity counts once. Metrics Insights alarms are priced per metric they read.
   *
   * @param metric a Metrics Insights query, which cannot be combined with the sample count options
   * @see https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_limits.html
   */
  addMillisBehindLatestAlarm(
    metric: MetricWithAlarmSupport,
    props: MaxIteratorAgeThreshold,
    disambiguator?: string,
  ) {
    if (
      props.minSampleCountToEvaluateDatapoint ||
      props.minMetricSamplesToAlarm
    ) {
      throw new Error(
        "minSampleCountToEvaluateDatapoint and minMetricSamplesToAlarm are not supported for the millisBehindLatest alarm, because it is a Metrics Insights query",
      );
    }
    return this.alarmFactory.addAlarm(metric, {
      // no data means no source is reporting (for example, the application is not running),
      // which the downtime alarm covers
      treatMissingData:
        props.treatMissingDataOverride ?? TreatMissingData.MISSING,
      comparisonOperator:
        props.comparisonOperatorOverride ??
        ComparisonOperator.GREATER_THAN_THRESHOLD,
      ...props,
      disambiguator,
      threshold: props.maxAgeInMillis,
      alarmNameSuffix: "MillisBehindLatest",
      alarmDescription:
        "Application is too far behind the latest record of a Kinesis source",
      alarmDedupeStringSuffix: "KDAMillisBehindLatestAlarm",
    });
  }

  addCheckpointFailureCountAlarm(
    metric: MetricWithAlarmSupport,
    props: ErrorCountThreshold,
    disambiguator?: string,
  ) {
    return this.errorAlarmFactory.addErrorCountAlarm(
      metric,
      ErrorType.FAILURE,
      props,
      disambiguator,
    );
  }

  addCheckpointFailureRateAlarm(
    metric: MetricWithAlarmSupport,
    props: ErrorRateThreshold,
    disambiguator?: string,
  ) {
    return this.errorAlarmFactory.addErrorRateAlarm(
      metric,
      ErrorType.FAILURE,
      props,
      disambiguator,
    );
  }
}
