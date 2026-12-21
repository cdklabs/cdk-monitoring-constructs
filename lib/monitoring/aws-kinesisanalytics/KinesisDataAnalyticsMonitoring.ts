import {
  GraphWidget,
  HorizontalAnnotation,
  IWidget,
} from "aws-cdk-lib/aws-cloudwatch";

import {
  KinesisDataAnalyticsMetricFactory,
  KinesisDataAnalyticsMetricFactoryProps,
} from "./KinesisDataAnalyticsMetricFactory";
import {
  BaseMonitoringProps,
  CountAxisFromZero,
  DefaultGraphWidgetHeight,
  DefaultSummaryWidgetHeight,
  ErrorCountThreshold,
  ErrorRateThreshold,
  FullRestartCountThreshold,
  KinesisDataAnalyticsAlarmFactory,
  MaxBackPressuredTimeMsPerSecondThreshold,
  MaxDowntimeThreshold,
  MaxIteratorAgeThreshold,
  MetricWithAlarmSupport,
  Monitoring,
  MonitoringScope,
  PercentageAxisFromZeroToHundred,
  QuarterWidth,
  RateAxisFromZero,
  SizeAxisBytesFromZero,
  TimeAxisMillisFromZero,
} from "../../common";
import {
  MonitoringHeaderWidget,
  MonitoringNamingStrategy,
} from "../../dashboard";

export interface KinesisDataAnalyticsMonitoringOptions
  extends BaseMonitoringProps {
  readonly addDowntimeAlarm?: Record<string, MaxDowntimeThreshold>;

  readonly addFullRestartCountAlarm?: Record<string, FullRestartCountThreshold>;

  readonly addFullRestartRateAlarm?: Record<string, ErrorRateThreshold>;

  readonly addBackPressuredTimeMsPerSecondAlarm?: Record<
    string,
    MaxBackPressuredTimeMsPerSecondThreshold
  >;

  readonly addCheckpointFailureCountAlarm?: Record<string, ErrorCountThreshold>;

  readonly addCheckpointFailureRateAlarm?: Record<string, ErrorRateThreshold>;

  /**
   * Alarms when the Kinesis source that is furthest behind exceeds the threshold (millisBehindLatest, Maximum).
   * One alarm covers every Kinesis source of the application; no stream name or Id is needed.
   * Missing data is treated as missing by default, since no data means no source is reporting.
   *
   * Each alarm (each severity, such as Warning and Critical) is one Metrics Insights alarm.
   * CloudWatch allows at most 200 Metrics Insights alarms per account and Region, and this quota cannot be raised,
   * so enabling two severities on more than 100 applications in one account fails at deploy.
   * Metrics Insights alarms are priced per metric they read.
   * The alarm must be in the same Region as the metrics.
   *
   * @see https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_limits.html
   * @see https://aws.amazon.com/cloudwatch/pricing/
   * @see KinesisDataAnalyticsMetricFactory.metricMaxMillisBehindLatestMaxMs
   */
  readonly addMillisBehindLatestAlarm?: Record<string, MaxIteratorAgeThreshold>;
}

export interface KinesisDataAnalyticsMonitoringProps
  extends KinesisDataAnalyticsMetricFactoryProps,
    KinesisDataAnalyticsMonitoringOptions {}

export class KinesisDataAnalyticsMonitoring extends Monitoring {
  readonly title: string;
  readonly kinesisDataAnalyticsUrl?: string;

  readonly kdaAlarmFactory: KinesisDataAnalyticsAlarmFactory;
  readonly downtimeAnnotations: HorizontalAnnotation[];
  readonly fullRestartAnnotations: HorizontalAnnotation[];
  readonly fullRestartRateAnnotations: HorizontalAnnotation[];
  readonly backPressuredTimeMsPerSecondAnnotations: HorizontalAnnotation[];
  readonly checkpointFailureCountAnnotations: HorizontalAnnotation[];
  readonly checkpointFailureRateAnnotations: HorizontalAnnotation[];
  readonly millisBehindLatestAnnotations: HorizontalAnnotation[];

  readonly cpuUtilizationPercentMetric: MetricWithAlarmSupport;
  readonly downtimeMsMetric: MetricWithAlarmSupport;
  readonly fullRestartsCountMetric: MetricWithAlarmSupport;
  readonly heapMemoryUtilizationPercentMetric: MetricWithAlarmSupport;
  readonly kpusCountMetric: MetricWithAlarmSupport;
  readonly lastCheckpointDurationMsMetric: MetricWithAlarmSupport;
  readonly lastCheckpointSizeBytesMetric: MetricWithAlarmSupport;
  readonly numberOfFailedCheckpointsCountMetric: MetricWithAlarmSupport;
  readonly oldGenerationGCCountMetric: MetricWithAlarmSupport;
  readonly oldGenerationGCTimeMsMetric: MetricWithAlarmSupport;
  readonly checkpointFailureRateMetric: MetricWithAlarmSupport;
  readonly fullRestartRateMetric: MetricWithAlarmSupport;
  readonly backPressuredTimeMsPerSecondMetric: MetricWithAlarmSupport;
  readonly millisBehindLatestPerSourceMetric: MetricWithAlarmSupport;
  readonly maxMillisBehindLatestMetric: MetricWithAlarmSupport;

  constructor(
    scope: MonitoringScope,
    props: KinesisDataAnalyticsMonitoringProps,
  ) {
    super(scope, props);

    const namingStrategy = new MonitoringNamingStrategy({
      ...props,
      fallbackConstructName: props.application,
    });
    this.title = namingStrategy.resolveHumanReadableName();
    this.kinesisDataAnalyticsUrl = scope
      .createAwsConsoleUrlFactory()
      .getKinesisAnalyticsUrl(props.application);

    const alarmFactory = this.createAlarmFactory(
      namingStrategy.resolveAlarmFriendlyName(),
    );
    this.kdaAlarmFactory = new KinesisDataAnalyticsAlarmFactory(alarmFactory);
    this.downtimeAnnotations = [];
    this.fullRestartAnnotations = [];
    this.fullRestartRateAnnotations = [];
    this.backPressuredTimeMsPerSecondAnnotations = [];
    this.checkpointFailureCountAnnotations = [];
    this.checkpointFailureRateAnnotations = [];
    this.millisBehindLatestAnnotations = [];

    const metricFactory = new KinesisDataAnalyticsMetricFactory(
      scope.createMetricFactory(),
      props,
    );

    this.cpuUtilizationPercentMetric =
      metricFactory.metricCpuUtilizationPercent();
    this.downtimeMsMetric = metricFactory.metricDowntimeMs();
    this.fullRestartsCountMetric = metricFactory.metricFullRestartsCount();
    this.heapMemoryUtilizationPercentMetric =
      metricFactory.metricHeapMemoryUtilizationPercent();
    this.kpusCountMetric = metricFactory.metricKPUsCount();
    this.lastCheckpointDurationMsMetric =
      metricFactory.metricLastCheckpointDurationMs();
    this.lastCheckpointSizeBytesMetric =
      metricFactory.metricLastCheckpointSizeBytes();
    this.numberOfFailedCheckpointsCountMetric =
      metricFactory.metricNumberOfFailedCheckpointsCount();
    this.oldGenerationGCCountMetric =
      metricFactory.metricOldGenerationGCCount();
    this.oldGenerationGCTimeMsMetric =
      metricFactory.metricOldGenerationGCTimeMs();
    this.checkpointFailureRateMetric =
      metricFactory.metricCheckpointFailureRate();
    this.fullRestartRateMetric = metricFactory.metricFullRestartRate();
    this.backPressuredTimeMsPerSecondMetric =
      metricFactory.metricBackPressuredTimeMsPerSecond();
    this.millisBehindLatestPerSourceMetric =
      metricFactory.metricMillisBehindLatestMaxMsPerSource();
    this.maxMillisBehindLatestMetric =
      metricFactory.metricMaxMillisBehindLatestMaxMs();

    for (const disambiguator in props.addDowntimeAlarm) {
      const alarmProps = props.addDowntimeAlarm[disambiguator];
      const createdAlarm = this.kdaAlarmFactory.addDowntimeAlarm(
        this.downtimeMsMetric,
        alarmProps,
        disambiguator,
      );
      this.downtimeAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }

    for (const disambiguator in props.addFullRestartCountAlarm) {
      const alarmProps = props.addFullRestartCountAlarm[disambiguator];
      const createdAlarm = this.kdaAlarmFactory.addFullRestartAlarm(
        this.fullRestartsCountMetric,
        alarmProps,
        disambiguator,
      );
      this.fullRestartAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }

    for (const disambiguator in props.addFullRestartRateAlarm) {
      const alarmProps = props.addFullRestartRateAlarm[disambiguator];
      const createdAlarm = this.kdaAlarmFactory.addFullRestartRateAlarm(
        this.fullRestartRateMetric,
        alarmProps,
        disambiguator,
      );
      this.fullRestartRateAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }

    for (const disambiguator in props.addBackPressuredTimeMsPerSecondAlarm) {
      const alarmProps =
        props.addBackPressuredTimeMsPerSecondAlarm[disambiguator];
      const createdAlarm =
        this.kdaAlarmFactory.addBackPressuredTimeMsPerSecondAlarm(
          this.backPressuredTimeMsPerSecondMetric,
          alarmProps,
          disambiguator,
        );
      this.backPressuredTimeMsPerSecondAnnotations.push(
        createdAlarm.annotation,
      );
      this.addAlarm(createdAlarm);
    }

    for (const disambiguator in props.addCheckpointFailureCountAlarm) {
      const alarmProps = props.addCheckpointFailureCountAlarm[disambiguator];
      const createdAlarm = this.kdaAlarmFactory.addCheckpointFailureCountAlarm(
        this.numberOfFailedCheckpointsCountMetric,
        alarmProps,
        disambiguator,
      );
      this.checkpointFailureCountAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }

    for (const disambiguator in props.addCheckpointFailureRateAlarm) {
      const alarmProps = props.addCheckpointFailureRateAlarm[disambiguator];
      const createdAlarm = this.kdaAlarmFactory.addCheckpointFailureRateAlarm(
        this.checkpointFailureRateMetric,
        alarmProps,
        disambiguator,
      );
      this.checkpointFailureRateAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }

    if (
      props.addMillisBehindLatestAlarm &&
      Object.keys(props.addMillisBehindLatestAlarm).length > 0 &&
      this.millisBehindLatestPerSourceMetric.toMetricConfig().mathExpression
        ?.searchRegion
    ) {
      throw new Error(
        "addMillisBehindLatestAlarm requires the metrics to be in the stack's Region, because a Metrics Insights alarm reads only its own Region",
      );
    }
    for (const disambiguator in props.addMillisBehindLatestAlarm) {
      const alarmProps = props.addMillisBehindLatestAlarm[disambiguator];
      const createdAlarm = this.kdaAlarmFactory.addMillisBehindLatestAlarm(
        this.maxMillisBehindLatestMetric,
        alarmProps,
        disambiguator,
      );
      this.millisBehindLatestAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }

    props.useCreatedAlarms?.consume(this.createdAlarms());
  }

  summaryWidgets(): IWidget[] {
    return [
      this.createTitleWidget(),
      ...this.createSummaryWidgetRow(DefaultSummaryWidgetHeight),
    ];
  }

  widgets(): IWidget[] {
    return [
      this.createTitleWidget(),
      ...this.createSummaryWidgetRow(DefaultGraphWidgetHeight),
      ...this.createCheckpointAndGcWidgets(),
    ];
  }

  createTitleWidget() {
    return new MonitoringHeaderWidget({
      family: "Kinesis Data Analytics",
      title: this.title,
      goToLinkUrl: this.kinesisDataAnalyticsUrl,
    });
  }

  createKPUWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "KPU Usage",
      left: [this.kpusCountMetric],
      leftYAxis: CountAxisFromZero,
    });
  }

  createResourceUtilizationWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Resource Utilization",
      left: [
        this.cpuUtilizationPercentMetric,
        this.heapMemoryUtilizationPercentMetric,
      ],
      leftYAxis: PercentageAxisFromZeroToHundred,
    });
  }

  createDownTimeWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Down Time",
      left: [this.downtimeMsMetric],
      leftYAxis: TimeAxisMillisFromZero,
      leftAnnotations: this.downtimeAnnotations,
    });
  }

  createFullRestartsWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Full Restarts",
      left: [this.fullRestartsCountMetric],
      leftYAxis: CountAxisFromZero,
      leftAnnotations: this.fullRestartAnnotations,
      right: [this.fullRestartRateMetric],
      rightYAxis: RateAxisFromZero,
      rightAnnotations: this.fullRestartRateAnnotations,
    });
  }

  createBackPressuredTimeWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Back Pressured Time",
      left: [this.backPressuredTimeMsPerSecondMetric],
      leftYAxis: TimeAxisMillisFromZero,
      leftAnnotations: this.backPressuredTimeMsPerSecondAnnotations,
    });
  }

  createMillisBehindLatestWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Millis Behind Latest",
      left: [this.millisBehindLatestPerSourceMetric],
      leftYAxis: TimeAxisMillisFromZero,
      leftAnnotations: this.millisBehindLatestAnnotations,
    });
  }

  createNumberOfFailedCheckpointsWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Checkpoint Failures",
      left: [this.numberOfFailedCheckpointsCountMetric],
      leftYAxis: CountAxisFromZero,
      leftAnnotations: this.checkpointFailureCountAnnotations,
      right: [this.checkpointFailureRateMetric],
      rightYAxis: RateAxisFromZero,
      rightAnnotations: this.checkpointFailureRateAnnotations,
    });
  }

  createLastCheckpointDurationWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Checkpoint Duration",
      left: [this.lastCheckpointDurationMsMetric],
      leftYAxis: TimeAxisMillisFromZero,
    });
  }

  createLastCheckpointSizeWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Checkpoint Size",
      left: [this.lastCheckpointSizeBytesMetric],
      leftYAxis: SizeAxisBytesFromZero,
    });
  }

  createGarbageCollectionWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Garbage Collection",
      left: [this.oldGenerationGCCountMetric],
      leftYAxis: CountAxisFromZero,
      right: [this.oldGenerationGCTimeMsMetric],
      rightYAxis: TimeAxisMillisFromZero,
    });
  }

  private createSummaryWidgetRow(height: number): GraphWidget[] {
    return [
      // KPUs
      this.createKPUWidget(QuarterWidth, height),
      // CPU And Heap Usage
      this.createResourceUtilizationWidget(QuarterWidth, height),
      // Down Time and Up Time
      this.createDownTimeWidget(QuarterWidth, height),
      // Full Restarts
      this.createFullRestartsWidget(QuarterWidth, height),
    ];
  }

  private createCheckpointAndGcWidgets(): GraphWidget[] {
    return [
      // Back Pressure
      this.createBackPressuredTimeWidget(
        QuarterWidth,
        DefaultGraphWidgetHeight,
      ),
      // Kinesis Source Lag
      this.createMillisBehindLatestWidget(
        QuarterWidth,
        DefaultGraphWidgetHeight,
      ),
      // Checkpointing
      this.createNumberOfFailedCheckpointsWidget(
        QuarterWidth,
        DefaultGraphWidgetHeight,
      ),
      // Checkpoint Duration
      this.createLastCheckpointDurationWidget(
        QuarterWidth,
        DefaultGraphWidgetHeight,
      ),
      // Checkpoint Size
      this.createLastCheckpointSizeWidget(
        QuarterWidth,
        DefaultGraphWidgetHeight,
      ),
      // Garbage Collection
      this.createGarbageCollectionWidget(
        QuarterWidth,
        DefaultGraphWidgetHeight,
      ),
    ];
  }
}
