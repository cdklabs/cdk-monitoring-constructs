import { DimensionsMap } from "aws-cdk-lib/aws-cloudwatch";

import {
  BaseMetricFactory,
  BaseMetricFactoryProps,
  MetricFactory,
  MetricStatistic,
} from "../../common";

const KinesisAnalyticsNamespace = "AWS/KinesisAnalytics";

export interface KinesisDataAnalyticsMetricFactoryProps
  extends BaseMetricFactoryProps {
  readonly application: string;
}

/**
 * Used internally by this class to ease generating metrics
 */
interface MetricsSpec {
  readonly name: string;
  readonly description: string;
  readonly metricStatistic?: MetricStatistic;
}

/**
 * @see https://docs.aws.amazon.com/kinesisanalytics/latest/java/metrics-dimensions.html
 */
export class KinesisDataAnalyticsMetricFactory extends BaseMetricFactory {
  protected readonly dimensionsMap: DimensionsMap;

  protected readonly application: string;

  constructor(
    metricFactory: MetricFactory,
    props: KinesisDataAnalyticsMetricFactoryProps,
  ) {
    super(metricFactory, props);

    this.application = props.application;
    this.dimensionsMap = {
      Application: props.application,
    };
  }

  metricKPUsCount() {
    return this.metric({
      name: "KPUs",
      description: "Kinesis Processing Units",
    });
  }

  metricDowntimeMs() {
    return this.metric({
      name: "downtime",
      description: "Downtime",
    });
  }

  metricUptimeMs() {
    return this.metric({
      name: "uptime",
      description: "Uptime",
    });
  }

  metricFullRestartsCount() {
    return this.metric({
      name: "fullRestarts",
      description: "Restarts",
    });
  }

  metricNumberOfFailedCheckpointsCount() {
    return this.metric({
      name: "numberOfFailedCheckpoints",
      description: "Failed Checkpoints",
      metricStatistic: MetricStatistic.SUM,
    });
  }

  metricLastCheckpointDurationMs() {
    return this.metric({
      name: "lastCheckpointDuration",
      description: "Last Checkpoint Duration",
    });
  }

  metricLastCheckpointSizeBytes() {
    return this.metric({
      name: "lastCheckpointSize",
      description: "Last Checkpoint Size",
      metricStatistic: MetricStatistic.SUM,
    });
  }

  metricCpuUtilizationPercent() {
    return this.metric({
      name: "cpuUtilization",
      description: "CPU Utilization",
    });
  }

  metricHeapMemoryUtilizationPercent() {
    return this.metric({
      name: "heapMemoryUtilization",
      description: "Heap Memory Utilization",
    });
  }

  metricOldGenerationGCTimeMs() {
    return this.metric({
      name: "oldGenerationGCTime",
      description: "GC Time",
    });
  }

  metricOldGenerationGCCount() {
    return this.metric({
      name: "oldGenerationGCCount",
      metricStatistic: MetricStatistic.N,
      description: "GC Count",
    });
  }

  metricBackPressuredTimeMsPerSecond() {
    return this.metric({
      name: "backPressuredTimeMsPerSecond",
      description: "Back Pressured Time",
    });
  }

  /**
   * Kinesis source lag (millisBehindLatest, Maximum), one time series per source, labelled by its Id.
   *
   * Managed Service for Apache Flink publishes this series with the dimensions Application, Flow and Id,
   * where Id identifies the source stream. The search matches every Id of this application,
   * so the caller does not need to know how Managed Flink encodes the stream name.
   * If the application's Kinesis connector does not publish millisBehindLatest, this widget is empty
   * and the alarm has no data, which is treated as missing.
   * A value of -1 means the source has not reported a value yet.
   *
   * This is a search expression, which can be graphed but not alarmed on;
   * see {@link metricMaxMillisBehindLatestMaxMs} for the alarm metric.
   *
   * @see https://docs.aws.amazon.com/managed-flink/latest/java/metrics-dimensions.html
   * @see KinesisDataStreamConsumerMonitoring for the lag of an enhanced fan-out consumer as reported by Kinesis
   */
  metricMillisBehindLatestMaxMsPerSource() {
    return this.metricFactory.createMetricSearch(
      `MetricName="millisBehindLatest"`,
      {
        ...this.dimensionsMap,
        Flow: undefined as unknown as string,
        Id: undefined as unknown as string,
      },
      MetricStatistic.MAX,
      KinesisAnalyticsNamespace,
      "${PROP('Dim.Id')}",
      undefined,
      this.region,
      this.account,
    );
  }

  /**
   * Kinesis source lag (millisBehindLatest) of the source that is furthest behind, as one time series.
   *
   * This is a CloudWatch Metrics Insights query over every Id of this application,
   * so sources added later are covered without a change. Only series with exactly the dimensions
   * Application, Flow and Id are matched, which leaves out any per-shard series.
   * When the metrics are in another account (for use in a CloudWatch monitoring account),
   * the query is limited to that account.
   * A Metrics Insights alarm reads only its own Region, so the alarm cannot be used for metrics in another Region.
   *
   * @see https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch-metrics-insights-alarms.html
   */
  metricMaxMillisBehindLatestMaxMs() {
    // the search metric resolves the account the same way as every other metric of this factory
    const searchAccount =
      this.metricMillisBehindLatestMaxMsPerSource().toMetricConfig()
        .mathExpression?.searchAccount;
    const accountFilter = searchAccount
      ? ` AND AWS.AccountId = '${searchAccount}'`
      : "";
    return this.metricFactory.createMetricMath(
      `SELECT MAX(millisBehindLatest) FROM SCHEMA("${KinesisAnalyticsNamespace}", Application, Flow, Id) WHERE Application = '${this.application}'${accountFilter}`,
      {},
      "Max Millis Behind Latest",
    );
  }

  metricCheckpointFailureRate() {
    // Flink reports this metric as the latest sum for the lifecycle of a job.
    // Therefore, we truly care about rate of change
    return this.metricFactory.createMetricMath(
      "RATE(numberOfFailedCheckpoints)",
      {
        numberOfFailedCheckpoints: this.metricNumberOfFailedCheckpointsCount(),
      },
      "Checkpoint Failure Rate",
    );
  }

  metricFullRestartRate() {
    // Flink reports this metric as the latest sum for the lifecycle of a job.
    // Therefore, we truly care about rate of change
    return this.metricFactory.createMetricMath(
      "RATE(fullRestarts)",
      {
        fullRestarts: this.metricFullRestartsCount(),
      },
      "Full Restart Rate",
    );
  }

  private metric(metricsSpec: MetricsSpec) {
    return this.metricFactory.createMetric(
      metricsSpec.name,
      metricsSpec.metricStatistic ?? MetricStatistic.AVERAGE,
      metricsSpec.description,
      this.dimensionsMap,
      undefined,
      KinesisAnalyticsNamespace,
      undefined,
      this.region,
      this.account,
    );
  }
}
