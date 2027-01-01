import { Duration } from "aws-cdk-lib";
import {
  GraphWidget,
  HorizontalAnnotation,
  IWidget,
  Row,
} from "aws-cdk-lib/aws-cloudwatch";
import { CfnFunction, Function, IFunction } from "aws-cdk-lib/aws-lambda";

import { LambdaFunctionEnhancedMetricFactory } from "./LambdaFunctionEnhancedMetricFactory";
import {
  LambdaFunctionMetricFactory,
  LambdaFunctionMetricFactoryProps,
} from "./LambdaFunctionMetricFactory";
import { LatestPublishedVersion } from "./LambdaManagedInstances";
import {
  AgeAlarmFactory,
  AlarmFactory,
  BaseMonitoringProps,
  CountAxisFromZero,
  DefaultGraphWidgetHeight,
  DefaultSummaryWidgetHeight,
  DurationThreshold,
  ErrorAlarmFactory,
  ErrorCountThreshold,
  ErrorRateThreshold,
  ErrorType,
  FullWidth,
  HalfWidth,
  HighTpsThreshold,
  LatencyAlarmFactory,
  LatencyThreshold,
  LatencyTimeoutPercentageThreshold,
  LatencyType,
  LowTpsThreshold,
  MaxAgeThreshold,
  MaxOffsetLagThreshold,
  MegabyteMillisecondAxisFromZero,
  MetricStatistic,
  MetricWithAlarmSupport,
  MinUsageCountThreshold,
  Monitoring,
  MonitoringScope,
  PercentageAxisFromZeroToHundred,
  QuarterWidth,
  RateAxisFromZero,
  RateComputationMethod,
  RunningTaskCountThreshold,
  RunningTaskRateThreshold,
  TaskHealthAlarmFactory,
  ThirdWidth,
  TimeAxisMillisFromZero,
  TpsAlarmFactory,
  UsageAlarmFactory,
  UsageThreshold,
  UsageType,
} from "../../common";
import {
  MonitoringHeaderWidget,
  MonitoringNamingStrategy,
} from "../../dashboard";

const DefaultLatencyTypesToRender = [
  LatencyType.P50,
  LatencyType.P90,
  LatencyType.P99,
];

export interface LambdaFunctionMonitoringOptions extends BaseMonitoringProps {
  /**
   * Indicates that the Lambda function handles an event source (e.g. DynamoDB event stream).
   * This impacts what widgets are shown, as well as validates the ability to use addMaxIteratorAgeAlarm.
   *
   * @default - true
   */
  readonly isIterator?: boolean;
  /**
   * Indicates that the Lambda function handles an event source which uses offsets for records (e.g. Kafka streams).
   * This impacts what widgets are shown, as well as validates the ability to use addMaxOffsetLagAlarm.
   *
   * @default - false
   */
  readonly isOffsetLag?: boolean;
  /**
   * Indicates that the Lambda function runs on Lambda Managed Instances.
   * Adds the Throttle Reasons widget and, when a capacity provider name can be read from the function's `CfnFunction`
   * and publishToLatestPublished is not the literal false, the Execution Environment Concurrency and Execution
   * Environment Utilization widgets for the `$LATEST.PUBLISHED` version; validates the ability to use the six
   * Managed Instances alarms. The capacity provider name is read from the function when the monitoring is created,
   * so attach the function to its capacity provider before monitorLambdaFunction (monitorScope reads it at synthesis).
   * A function on which no capacity provider name can be read gets the Throttle Reasons widget alone, and the two
   * execution environment utilization alarm props throw on it. Without this flag the function's capacity provider
   * configuration is not read and no throttle reason metric is requested; setting one of the six alarm props without
   * it throws.
   *
   * Across accounts or Regions the capacity provider name follows CDK's rules for a reference to a resource in
   * another environment: CDK refuses it across accounts, and across Regions unless the consuming stack sets
   * crossRegionReferences, for a capacity provider without a physical name, and synthesis then fails with
   * `Cannot use resource ... in a cross-environment fashion`. Give the capacity provider a `capacityProviderName`
   * (or `PhysicalName.GENERATE_IF_NEEDED`) to monitor it from another environment.
   *
   * In monitorScope this flag and the six alarm props apply to every `lambda.Function` the aspect visits (it skips a
   * Version, an Alias and an imported function). monitorScope does not skip a function that is also monitored
   * directly, so a scope with both kinds of functions either turns the aspect's Lambda branch off
   * (`lambda: { enabled: false }`) and monitors its functions directly, or calls monitorScope twice on two sub-scopes
   * with the flag only on the one that holds the Managed Instances functions.
   *
   * @default - false
   */
  readonly isManagedInstances?: boolean;

  readonly addLatencyP50Alarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;
  readonly addLatencyP90Alarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;
  readonly addLatencyP99Alarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;
  readonly addMaxLatencyAlarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;
  readonly addLatencyTM50Alarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;
  readonly addLatencyTM70Alarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;
  readonly addLatencyTM90Alarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;
  readonly addLatencyTM95Alarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;
  readonly addLatencyTM99Alarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;
  readonly addLatencyTM999Alarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;
  readonly addLatencyTM9999Alarm?: Record<
    string,
    LatencyThreshold | LatencyTimeoutPercentageThreshold
  >;

  /**
   * You can specify what latency types you want to be rendered in the dashboards.
   * Note: any latency type with an alarm will be also added automatically.
   * If the list is undefined, default values will be shown.
   * If the list is empty, only the latency types with an alarm will be shown (if any).
   * @default - p50, p90, p99 (@see DefaultLatencyTypesToRender)
   */
  readonly latencyTypesToRender?: LatencyType[];

  readonly addFaultCountAlarm?: Record<string, ErrorCountThreshold>;
  readonly addFaultRateAlarm?: Record<string, ErrorRateThreshold>;

  readonly addLowTpsAlarm?: Record<string, LowTpsThreshold>;
  readonly addHighTpsAlarm?: Record<string, HighTpsThreshold>;

  readonly addThrottlesCountAlarm?: Record<string, ErrorCountThreshold>;
  readonly addThrottlesRateAlarm?: Record<string, ErrorRateThreshold>;

  readonly addMinInvocationsCountAlarm?: Record<string, MinUsageCountThreshold>;

  readonly addConcurrentExecutionsCountAlarm?: Record<
    string,
    RunningTaskCountThreshold
  >;
  readonly addProvisionedConcurrencySpilloverInvocationsCountAlarm?: Record<
    string,
    RunningTaskCountThreshold
  >;
  readonly addProvisionedConcurrencySpilloverInvocationsRateAlarm?: Record<
    string,
    RunningTaskRateThreshold
  >;
  readonly addMaxIteratorAgeAlarm?: Record<string, MaxAgeThreshold>;

  readonly addMaxOffsetLagAlarm?: Record<string, MaxOffsetLagThreshold>;

  /**
   * Alarms on invocations throttled because the execution environment concurrency limit was reached. Needs isManagedInstances true.
   */
  readonly addConcurrencyThrottlesCountAlarm?: Record<
    string,
    ErrorCountThreshold
  >;
  /**
   * Alarms on invocations throttled because the execution environments ran out of CPU. Needs isManagedInstances true.
   */
  readonly addCpuThrottlesCountAlarm?: Record<string, ErrorCountThreshold>;
  /**
   * Alarms on invocations throttled because the execution environments ran out of memory. Needs isManagedInstances true.
   */
  readonly addMemoryThrottlesCountAlarm?: Record<string, ErrorCountThreshold>;
  /**
   * Alarms on invocations throttled because the execution environments ran out of disk. Needs isManagedInstances true.
   */
  readonly addDiskThrottlesCountAlarm?: Record<string, ErrorCountThreshold>;
  /**
   * Alarms on the Average CPU utilization of the `$LATEST.PUBLISHED` execution environments. Each numbered version has its own series, which this alarm does not read. Passing a Version or an Alias as lambdaFunction does not add them; this prop then throws.
   * Whether each execution environment reports its own datapoint, so that Average can hide one hot environment, is not verified.
   */
  readonly addExecutionEnvironmentCpuUtilizationAlarm?: Record<
    string,
    UsageThreshold
  >;
  /**
   * Alarms on the Average memory utilization of the `$LATEST.PUBLISHED` execution environments. Each numbered version has its own series, which this alarm does not read. Passing a Version or an Alias as lambdaFunction does not add them; this prop then throws.
   * Whether each execution environment reports its own datapoint, so that Average can hide one hot environment, is not verified.
   */
  readonly addExecutionEnvironmentMemoryUtilizationAlarm?: Record<
    string,
    UsageThreshold
  >;

  // Enhanced CPU metrics that are all time-based and not percent based
  readonly addEnhancedMonitoringMaxCpuTotalTimeAlarm?: Record<
    string,
    DurationThreshold
  >;
  readonly addEnhancedMonitoringP90CpuTotalTimeAlarm?: Record<
    string,
    DurationThreshold
  >;
  readonly addEnhancedMonitoringAvgCpuTotalTimeAlarm?: Record<
    string,
    DurationThreshold
  >;

  // Enhanced memory metrics that are percent-based
  readonly addEnhancedMonitoringMaxMemoryUtilizationAlarm?: Record<
    string,
    UsageThreshold
  >;
  readonly addEnhancedMonitoringP90MemoryUtilizationAlarm?: Record<
    string,
    UsageThreshold
  >;
  readonly addEnhancedMonitoringAvgMemoryUtilizationAlarm?: Record<
    string,
    UsageThreshold
  >;

  // Enhanced init duration metrics that are time-based
  readonly addEnhancedMonitoringMaxInitDurationAlarm?: Record<
    string,
    DurationThreshold
  >;
  readonly addEnhancedMonitoringP90InitDurationAlarm?: Record<
    string,
    DurationThreshold
  >;
  readonly addEnhancedMonitoringAvgInitDurationAlarm?: Record<
    string,
    DurationThreshold
  >;
}

export interface LambdaFunctionMonitoringProps
  extends LambdaFunctionMetricFactoryProps,
    LambdaFunctionMonitoringOptions {}

export class LambdaFunctionMonitoring extends Monitoring {
  readonly title: string;
  readonly functionUrl?: string;

  readonly namingStrategy: MonitoringNamingStrategy;
  readonly metricFactory: LambdaFunctionMetricFactory;
  readonly alarmFactory: AlarmFactory;
  readonly errorAlarmFactory: ErrorAlarmFactory;
  readonly latencyAlarmFactory: LatencyAlarmFactory;
  readonly tpsAlarmFactory: TpsAlarmFactory;
  readonly taskHealthAlarmFactory: TaskHealthAlarmFactory;
  readonly ageAlarmFactory: AgeAlarmFactory;
  readonly usageAlarmFactory: UsageAlarmFactory;

  readonly latencyAnnotations: HorizontalAnnotation[];
  readonly errorCountAnnotations: HorizontalAnnotation[];
  readonly errorRateAnnotations: HorizontalAnnotation[];
  readonly invocationCountAnnotations: HorizontalAnnotation[];
  readonly invocationRateAnnotations: HorizontalAnnotation[];
  readonly tpsAnnotations: HorizontalAnnotation[];
  readonly cpuTotalTimeAnnotations: HorizontalAnnotation[];
  readonly memoryUsageAnnotations: HorizontalAnnotation[];
  readonly maxIteratorAgeAnnotations: HorizontalAnnotation[];
  readonly maxOffsetLagAnnotations: HorizontalAnnotation[];
  readonly initDurationAnnotations: HorizontalAnnotation[];
  readonly throttleReasonAnnotations: HorizontalAnnotation[];
  readonly executionEnvironmentUtilizationAnnotations: HorizontalAnnotation[];

  readonly tpsMetric: MetricWithAlarmSupport;
  readonly p50LatencyMetric: MetricWithAlarmSupport;
  readonly p90LatencyMetric: MetricWithAlarmSupport;
  readonly p99LatencyMetric: MetricWithAlarmSupport;
  readonly maxLatencyMetric: MetricWithAlarmSupport;
  // keys are LatencyType, but JSII doesn't like non-string types
  readonly latencyMetrics: Record<string, MetricWithAlarmSupport>;
  readonly latencyTypesToRender: string[];
  readonly faultCountMetric: MetricWithAlarmSupport;
  readonly faultRateMetric: MetricWithAlarmSupport;
  readonly invocationCountMetric: MetricWithAlarmSupport;
  readonly throttlesCountMetric: MetricWithAlarmSupport;
  readonly throttlesRateMetric: MetricWithAlarmSupport;
  readonly concurrentExecutionsCountMetric: MetricWithAlarmSupport;
  readonly provisionedConcurrencySpilloverInvocationsCountMetric: MetricWithAlarmSupport;
  readonly provisionedConcurrencySpilloverInvocationsRateMetric: MetricWithAlarmSupport;

  readonly isIterator: boolean;
  readonly maxIteratorAgeMetric: MetricWithAlarmSupport;
  readonly isOffsetLag: boolean;
  readonly maxOffsetLagMetric: MetricWithAlarmSupport;

  readonly isManagedInstances: boolean;
  readonly hasExecutionEnvironmentMetrics: boolean;
  readonly concurrencyThrottlesCountMetric?: MetricWithAlarmSupport;
  readonly cpuThrottlesCountMetric?: MetricWithAlarmSupport;
  readonly memoryThrottlesCountMetric?: MetricWithAlarmSupport;
  readonly diskThrottlesCountMetric?: MetricWithAlarmSupport;
  readonly executionEnvironmentConcurrencyMetric?: MetricWithAlarmSupport;
  readonly executionEnvironmentConcurrencyLimitMetric?: MetricWithAlarmSupport;
  readonly executionEnvironmentCpuUtilizationMetric?: MetricWithAlarmSupport;
  readonly executionEnvironmentMaxCpuUtilizationMetric?: MetricWithAlarmSupport;
  readonly executionEnvironmentMemoryUtilizationMetric?: MetricWithAlarmSupport;
  readonly executionEnvironmentMaxMemoryUtilizationMetric?: MetricWithAlarmSupport;

  readonly lambdaInsightsEnabled: boolean;
  readonly enhancedMetricFactory?: LambdaFunctionEnhancedMetricFactory;
  readonly enhancedMonitoringMaxCpuTotalTimeMetric?: MetricWithAlarmSupport;
  readonly enhancedMonitoringP90CpuTotalTimeMetric?: MetricWithAlarmSupport;
  readonly enhancedMonitoringAvgCpuTotalTimeMetric?: MetricWithAlarmSupport;
  readonly enhancedMonitoringMaxMemoryUtilizationMetric?: MetricWithAlarmSupport;
  readonly enhancedMonitoringP90MemoryUtilizationMetric?: MetricWithAlarmSupport;
  readonly enhancedMonitoringAvgMemoryUtilizationMetric?: MetricWithAlarmSupport;
  readonly enhancedMonitoringMaxInitDurationMetric?: MetricWithAlarmSupport;
  readonly enhancedMonitoringP90InitDurationMetric?: MetricWithAlarmSupport;
  readonly enhancedMonitoringAvgInitDurationMetric?: MetricWithAlarmSupport;
  readonly enhancedMetricFunctionCostMetric?: MetricWithAlarmSupport;

  constructor(scope: MonitoringScope, props: LambdaFunctionMonitoringProps) {
    super(scope, props);

    this.namingStrategy = new MonitoringNamingStrategy({
      ...props,
      namedConstruct: props.lambdaFunction,
      fallbackConstructName: this.resolveFunctionName(props.lambdaFunction),
    });

    this.title = this.namingStrategy.resolveHumanReadableName();
    this.functionUrl = scope
      .createAwsConsoleUrlFactory()
      .getLambdaFunctionUrl(props.lambdaFunction.functionName);

    this.alarmFactory = this.createAlarmFactory(
      this.namingStrategy.resolveAlarmFriendlyName(),
    );
    this.errorAlarmFactory = new ErrorAlarmFactory(this.alarmFactory);
    this.latencyAlarmFactory = new LatencyAlarmFactory(this.alarmFactory);
    this.tpsAlarmFactory = new TpsAlarmFactory(this.alarmFactory);
    this.taskHealthAlarmFactory = new TaskHealthAlarmFactory(this.alarmFactory);
    this.ageAlarmFactory = new AgeAlarmFactory(this.alarmFactory);
    this.usageAlarmFactory = new UsageAlarmFactory(this.alarmFactory);

    this.latencyAnnotations = [];
    this.errorCountAnnotations = [];
    this.errorRateAnnotations = [];
    this.invocationCountAnnotations = [];
    this.invocationRateAnnotations = [];
    this.tpsAnnotations = [];
    this.cpuTotalTimeAnnotations = [];
    this.memoryUsageAnnotations = [];
    this.maxIteratorAgeAnnotations = [];
    this.maxOffsetLagAnnotations = [];
    this.initDurationAnnotations = [];
    this.throttleReasonAnnotations = [];
    this.executionEnvironmentUtilizationAnnotations = [];

    this.metricFactory = new LambdaFunctionMetricFactory(
      scope.createMetricFactory(),
      props,
    );
    this.tpsMetric = this.metricFactory.metricInvocationRate(
      RateComputationMethod.PER_SECOND,
    );
    this.latencyMetrics = {};
    Object.values(LatencyType).forEach((latencyType) => {
      this.latencyMetrics[latencyType] =
        this.metricFactory.metricLatencyInMillis(latencyType);
    });
    this.latencyTypesToRender = [
      ...(props.latencyTypesToRender ?? DefaultLatencyTypesToRender),
    ];
    this.p50LatencyMetric = this.latencyMetrics[LatencyType.P50];
    this.p90LatencyMetric = this.latencyMetrics[LatencyType.P90];
    this.p99LatencyMetric = this.latencyMetrics[LatencyType.P99];
    this.maxLatencyMetric = this.latencyMetrics[LatencyType.MAX];
    this.faultCountMetric = this.metricFactory.metricFaultCount();
    this.faultRateMetric = this.metricFactory.metricFaultRate();
    this.invocationCountMetric = this.metricFactory.metricInvocationCount();
    this.throttlesCountMetric = this.metricFactory.metricThrottlesCount();
    this.throttlesRateMetric = this.metricFactory.metricThrottlesRate();
    this.concurrentExecutionsCountMetric =
      this.metricFactory.metricConcurrentExecutions();
    this.provisionedConcurrencySpilloverInvocationsCountMetric =
      this.metricFactory.metricProvisionedConcurrencySpilloverInvocations();
    this.provisionedConcurrencySpilloverInvocationsRateMetric =
      this.metricFactory.metricProvisionedConcurrencySpilloverRate();

    this.isIterator = props.isIterator ?? true;
    this.maxIteratorAgeMetric =
      this.metricFactory.metricMaxIteratorAgeInMillis();
    this.isOffsetLag = props.isOffsetLag ?? false;
    this.maxOffsetLagMetric =
      this.metricFactory.metricMaxOffsetLagInNumberOfRecords();

    this.isManagedInstances = props.isManagedInstances ?? false;
    this.hasExecutionEnvironmentMetrics =
      this.isManagedInstances &&
      this.metricFactory.hasExecutionEnvironmentMetrics;
    if (this.isManagedInstances) {
      this.concurrencyThrottlesCountMetric =
        this.metricFactory.metricConcurrencyThrottlesCount();
      this.cpuThrottlesCountMetric =
        this.metricFactory.metricCpuThrottlesCount();
      this.memoryThrottlesCountMetric =
        this.metricFactory.metricMemoryThrottlesCount();
      this.diskThrottlesCountMetric =
        this.metricFactory.metricDiskThrottlesCount();
    }
    if (this.hasExecutionEnvironmentMetrics) {
      this.executionEnvironmentConcurrencyMetric =
        this.metricFactory.metricExecutionEnvironmentConcurrency();
      this.executionEnvironmentConcurrencyLimitMetric =
        this.metricFactory.metricExecutionEnvironmentConcurrencyLimit();
      this.executionEnvironmentCpuUtilizationMetric =
        this.metricFactory.metricExecutionEnvironmentCpuUtilization();
      this.executionEnvironmentMaxCpuUtilizationMetric =
        this.metricFactory.metricExecutionEnvironmentCpuUtilization(
          MetricStatistic.MAX,
        );
      this.executionEnvironmentMemoryUtilizationMetric =
        this.metricFactory.metricExecutionEnvironmentMemoryUtilization();
      this.executionEnvironmentMaxMemoryUtilizationMetric =
        this.metricFactory.metricExecutionEnvironmentMemoryUtilization(
          MetricStatistic.MAX,
        );
    }

    this.lambdaInsightsEnabled = props.lambdaInsightsEnabled ?? false;
    if (props.lambdaInsightsEnabled) {
      this.enhancedMetricFactory = new LambdaFunctionEnhancedMetricFactory(
        scope.createMetricFactory(),
        props,
      );
      this.enhancedMonitoringMaxCpuTotalTimeMetric =
        this.enhancedMetricFactory.enhancedMetricMaxCpuTotalTime();
      this.enhancedMonitoringP90CpuTotalTimeMetric =
        this.enhancedMetricFactory.enhancedMetricP90CpuTotalTime();
      this.enhancedMonitoringAvgCpuTotalTimeMetric =
        this.enhancedMetricFactory.enhancedMetricAvgCpuTotalTime();
      this.enhancedMonitoringMaxMemoryUtilizationMetric =
        this.enhancedMetricFactory.enhancedMetricMaxMemoryUtilization();
      this.enhancedMonitoringP90MemoryUtilizationMetric =
        this.enhancedMetricFactory.enhancedMetricP90MemoryUtilization();
      this.enhancedMonitoringAvgMemoryUtilizationMetric =
        this.enhancedMetricFactory.enhancedMetricAvgMemoryUtilization();
      this.enhancedMonitoringMaxInitDurationMetric =
        this.enhancedMetricFactory.enhancedMetricMaxInitDuration();
      this.enhancedMonitoringP90InitDurationMetric =
        this.enhancedMetricFactory.enhancedMetricP90InitDuration();
      this.enhancedMonitoringAvgInitDurationMetric =
        this.enhancedMetricFactory.enhancedMetricAvgInitDuration();
      this.enhancedMetricFunctionCostMetric =
        this.enhancedMetricFactory.enhancedMetricFunctionCost();

      for (const disambiguator in props.addEnhancedMonitoringMaxCpuTotalTimeAlarm) {
        const alarmProps =
          props.addEnhancedMonitoringMaxCpuTotalTimeAlarm[disambiguator];
        const createdAlarm = this.latencyAlarmFactory.addDurationAlarm(
          /* eslint-disable @typescript-eslint/no-non-null-assertion */
          this.enhancedMonitoringMaxCpuTotalTimeMetric!,
          /* eslint-enable @typescript-eslint/no-non-null-assertion */
          LatencyType.P100,
          alarmProps,
          disambiguator,
        );
        this.cpuTotalTimeAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
      for (const disambiguator in props.addEnhancedMonitoringP90CpuTotalTimeAlarm) {
        const alarmProps =
          props.addEnhancedMonitoringP90CpuTotalTimeAlarm[disambiguator];
        const createdAlarm = this.latencyAlarmFactory.addDurationAlarm(
          /* eslint-disable @typescript-eslint/no-non-null-assertion */
          this.enhancedMonitoringP90CpuTotalTimeMetric!,
          /* eslint-enable @typescript-eslint/no-non-null-assertion */
          LatencyType.P90,
          alarmProps,
          disambiguator,
        );
        this.cpuTotalTimeAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
      for (const disambiguator in props.addEnhancedMonitoringAvgCpuTotalTimeAlarm) {
        const alarmProps =
          props.addEnhancedMonitoringAvgCpuTotalTimeAlarm[disambiguator];
        const createdAlarm = this.latencyAlarmFactory.addDurationAlarm(
          /* eslint-disable @typescript-eslint/no-non-null-assertion */
          this.enhancedMonitoringAvgCpuTotalTimeMetric!,
          /* eslint-enable @typescript-eslint/no-non-null-assertion */
          LatencyType.AVERAGE,
          alarmProps,
          disambiguator,
        );
        this.cpuTotalTimeAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
      for (const disambiguator in props.addEnhancedMonitoringMaxMemoryUtilizationAlarm) {
        const alarmProps =
          props.addEnhancedMonitoringMaxMemoryUtilizationAlarm[disambiguator];
        const createdAlarm =
          this.usageAlarmFactory.addMaxMemoryUsagePercentAlarm(
            /* eslint-disable @typescript-eslint/no-non-null-assertion */
            this.enhancedMonitoringMaxMemoryUtilizationMetric!,
            /* eslint-enable @typescript-eslint/no-non-null-assertion */
            alarmProps,
            disambiguator,
          );
        this.memoryUsageAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
      for (const disambiguator in props.addEnhancedMonitoringP90MemoryUtilizationAlarm) {
        const alarmProps =
          props.addEnhancedMonitoringP90MemoryUtilizationAlarm[disambiguator];
        const createdAlarm = this.usageAlarmFactory.addMemoryUsagePercentAlarm(
          /* eslint-disable @typescript-eslint/no-non-null-assertion */
          this.enhancedMonitoringP90MemoryUtilizationMetric!,
          /* eslint-enable @typescript-eslint/no-non-null-assertion */
          alarmProps,
          UsageType.P90,
          disambiguator,
        );
        this.memoryUsageAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
      for (const disambiguator in props.addEnhancedMonitoringAvgMemoryUtilizationAlarm) {
        const alarmProps =
          props.addEnhancedMonitoringAvgMemoryUtilizationAlarm[disambiguator];
        const createdAlarm = this.usageAlarmFactory.addMemoryUsagePercentAlarm(
          /* eslint-disable @typescript-eslint/no-non-null-assertion */
          this.enhancedMonitoringAvgMemoryUtilizationMetric!,
          /* eslint-enable @typescript-eslint/no-non-null-assertion */
          alarmProps,
          UsageType.AVERAGE,
          disambiguator,
        );
        this.memoryUsageAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
      for (const disambiguator in props.addEnhancedMonitoringMaxInitDurationAlarm) {
        const alarmProps =
          props.addEnhancedMonitoringMaxInitDurationAlarm[disambiguator];
        const createdAlarm = this.latencyAlarmFactory.addCustomDurationAlarm(
          /* eslint-disable @typescript-eslint/no-non-null-assertion */
          this.enhancedMonitoringMaxInitDurationMetric!,
          /* eslint-enable @typescript-eslint/no-non-null-assertion */
          LatencyType.MAX,
          alarmProps,
          "InitDuration",
          disambiguator,
        );
        this.initDurationAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
      for (const disambiguator in props.addEnhancedMonitoringP90InitDurationAlarm) {
        const alarmProps =
          props.addEnhancedMonitoringP90InitDurationAlarm[disambiguator];
        const createdAlarm = this.latencyAlarmFactory.addCustomDurationAlarm(
          /* eslint-disable @typescript-eslint/no-non-null-assertion */
          this.enhancedMonitoringP90InitDurationMetric!,
          /* eslint-enable @typescript-eslint/no-non-null-assertion */
          LatencyType.P90,
          alarmProps,
          "InitDuration",
          disambiguator,
        );
        this.initDurationAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
      for (const disambiguator in props.addEnhancedMonitoringAvgInitDurationAlarm) {
        const alarmProps =
          props.addEnhancedMonitoringAvgInitDurationAlarm[disambiguator];
        const createdAlarm = this.latencyAlarmFactory.addCustomDurationAlarm(
          /* eslint-disable @typescript-eslint/no-non-null-assertion */
          this.enhancedMonitoringAvgInitDurationMetric!,
          /* eslint-enable @typescript-eslint/no-non-null-assertion */
          LatencyType.AVERAGE,
          alarmProps,
          "InitDuration",
          disambiguator,
        );
        this.initDurationAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
    }
    const latencyAlarmDefinitions = {
      [LatencyType.P50]: props.addLatencyP50Alarm,
      [LatencyType.P90]: props.addLatencyP90Alarm,
      [LatencyType.P99]: props.addLatencyP99Alarm,
      [LatencyType.MAX]: props.addMaxLatencyAlarm,
      [LatencyType.TM50]: props.addLatencyTM50Alarm,
      [LatencyType.TM70]: props.addLatencyTM70Alarm,
      [LatencyType.TM90]: props.addLatencyTM90Alarm,
      [LatencyType.TM95]: props.addLatencyTM95Alarm,
      [LatencyType.TM99]: props.addLatencyTM99Alarm,
      [LatencyType.TM999]: props.addLatencyTM999Alarm,
      [LatencyType.TM9999]: props.addLatencyTM9999Alarm,
    };
    for (const [latencyType, alarmDefinition] of Object.entries(
      latencyAlarmDefinitions,
    )) {
      for (const disambiguator in alarmDefinition) {
        const alarmProps = alarmDefinition[disambiguator];
        const latencyTypeEnum = latencyType as LatencyType;
        const createdAlarm = this.latencyAlarmFactory.addLatencyAlarm(
          this.latencyMetrics[latencyTypeEnum],
          latencyTypeEnum,
          this.convertToLatencyThreshold(alarmProps, props.lambdaFunction),
          disambiguator,
        );
        this.latencyAnnotations.push(createdAlarm.annotation);
        this.latencyTypesToRender.push(latencyTypeEnum);
        this.addAlarm(createdAlarm);
      }
    }

    for (const disambiguator in props.addFaultCountAlarm) {
      const alarmProps = props.addFaultCountAlarm[disambiguator];
      const createdAlarm = this.errorAlarmFactory.addErrorCountAlarm(
        this.faultCountMetric,
        ErrorType.FAULT,
        alarmProps,
        disambiguator,
      );
      this.errorCountAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addFaultRateAlarm) {
      const alarmProps = props.addFaultRateAlarm[disambiguator];
      const createdAlarm = this.errorAlarmFactory.addErrorRateAlarm(
        this.faultRateMetric,
        ErrorType.FAULT,
        alarmProps,
        disambiguator,
      );
      this.errorRateAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addLowTpsAlarm) {
      const alarmProps = props.addLowTpsAlarm[disambiguator];
      const createdAlarm = this.tpsAlarmFactory.addMinTpsAlarm(
        this.tpsMetric,
        alarmProps,
        disambiguator,
      );
      this.tpsAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addHighTpsAlarm) {
      const alarmProps = props.addHighTpsAlarm[disambiguator];
      const createdAlarm = this.tpsAlarmFactory.addMaxTpsAlarm(
        this.tpsMetric,
        alarmProps,
        disambiguator,
      );
      this.tpsAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addThrottlesCountAlarm) {
      const alarmProps = props.addThrottlesCountAlarm[disambiguator];
      const createdAlarm = this.errorAlarmFactory.addErrorCountAlarm(
        this.throttlesCountMetric,
        ErrorType.THROTTLED,
        alarmProps,
        disambiguator,
      );
      this.invocationCountAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addThrottlesRateAlarm) {
      const alarmProps = props.addThrottlesRateAlarm[disambiguator];
      const createdAlarm = this.errorAlarmFactory.addErrorRateAlarm(
        this.throttlesRateMetric,
        ErrorType.THROTTLED,
        alarmProps,
        disambiguator,
      );
      this.invocationRateAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addMinInvocationsCountAlarm) {
      const alarmProps = props.addMinInvocationsCountAlarm[disambiguator];
      const createdAlarm = this.usageAlarmFactory.addMinUsageCountAlarm(
        this.invocationCountMetric,
        alarmProps,
        disambiguator,
      );
      this.invocationCountAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addConcurrentExecutionsCountAlarm) {
      const alarmProps = props.addConcurrentExecutionsCountAlarm[disambiguator];
      const createdAlarm = this.taskHealthAlarmFactory.addRunningTaskCountAlarm(
        this.concurrentExecutionsCountMetric,
        alarmProps,
        disambiguator,
      );
      this.invocationCountAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addProvisionedConcurrencySpilloverInvocationsCountAlarm) {
      const alarmProps =
        props.addProvisionedConcurrencySpilloverInvocationsCountAlarm[
          disambiguator
        ];
      const createdAlarm = this.taskHealthAlarmFactory.addRunningTaskCountAlarm(
        this.provisionedConcurrencySpilloverInvocationsCountMetric,
        alarmProps,
        disambiguator,
      );
      this.invocationCountAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addProvisionedConcurrencySpilloverInvocationsRateAlarm) {
      const alarmProps =
        props.addProvisionedConcurrencySpilloverInvocationsRateAlarm[
          disambiguator
        ];
      const createdAlarm = this.taskHealthAlarmFactory.addRunningTaskRateAlarm(
        this.provisionedConcurrencySpilloverInvocationsRateMetric,
        alarmProps,
        disambiguator,
      );
      this.invocationRateAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addMaxIteratorAgeAlarm) {
      if (!this.isIterator) {
        throw new Error(
          "addMaxIteratorAgeAlarm is not applicable if isIterator is not true",
        );
      }

      const alarmProps = props.addMaxIteratorAgeAlarm[disambiguator];
      const createdAlarm = this.ageAlarmFactory.addIteratorMaxAgeAlarm(
        this.maxIteratorAgeMetric,
        alarmProps,
        disambiguator,
      );
      this.maxIteratorAgeAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addMaxOffsetLagAlarm) {
      if (!this.isOffsetLag) {
        throw new Error(
          "addMaxOffsetLagAlarm is not applicable if isOffsetLag is not true",
        );
      }

      const alarmProps = props.addMaxOffsetLagAlarm[disambiguator];
      const createdAlarm = this.ageAlarmFactory.addMaxOffsetLagAlarm(
        this.maxOffsetLagMetric,
        alarmProps,
        disambiguator,
      );
      this.maxOffsetLagAnnotations.push(createdAlarm.annotation);
      this.addAlarm(createdAlarm);
    }

    const throttleReasonAlarmDefinitions = [
      {
        propName: "addConcurrencyThrottlesCountAlarm",
        alarms: props.addConcurrencyThrottlesCountAlarm,
        metric: this.concurrencyThrottlesCountMetric,
        errorType: "ConcurrencyThrottles",
      },
      {
        propName: "addCpuThrottlesCountAlarm",
        alarms: props.addCpuThrottlesCountAlarm,
        metric: this.cpuThrottlesCountMetric,
        errorType: "CPUThrottles",
      },
      {
        propName: "addMemoryThrottlesCountAlarm",
        alarms: props.addMemoryThrottlesCountAlarm,
        metric: this.memoryThrottlesCountMetric,
        errorType: "MemoryThrottles",
      },
      {
        propName: "addDiskThrottlesCountAlarm",
        alarms: props.addDiskThrottlesCountAlarm,
        metric: this.diskThrottlesCountMetric,
        errorType: "DiskThrottles",
      },
    ];
    for (const {
      propName,
      alarms,
      metric,
      errorType,
    } of throttleReasonAlarmDefinitions) {
      for (const disambiguator in alarms) {
        this.requireManagedInstances(propName);

        const createdAlarm = this.errorAlarmFactory.addErrorCountAlarm(
          /* eslint-disable @typescript-eslint/no-non-null-assertion */
          metric!,
          /* eslint-enable @typescript-eslint/no-non-null-assertion */
          errorType,
          alarms[disambiguator],
          disambiguator,
        );
        this.throttleReasonAnnotations.push(createdAlarm.annotation);
        this.addAlarm(createdAlarm);
      }
    }
    for (const disambiguator in props.addExecutionEnvironmentCpuUtilizationAlarm) {
      this.requireExecutionEnvironmentMetrics(
        "addExecutionEnvironmentCpuUtilizationAlarm",
      );

      const alarmProps =
        props.addExecutionEnvironmentCpuUtilizationAlarm[disambiguator];
      const createdAlarm = this.usageAlarmFactory.addMaxCpuUsagePercentAlarm(
        /* eslint-disable @typescript-eslint/no-non-null-assertion */
        this.executionEnvironmentCpuUtilizationMetric!,
        /* eslint-enable @typescript-eslint/no-non-null-assertion */
        alarmProps,
        disambiguator,
        UsageType.AVERAGE,
        "ExecutionEnvironment",
      );
      this.executionEnvironmentUtilizationAnnotations.push(
        createdAlarm.annotation,
      );
      this.addAlarm(createdAlarm);
    }
    for (const disambiguator in props.addExecutionEnvironmentMemoryUtilizationAlarm) {
      this.requireExecutionEnvironmentMetrics(
        "addExecutionEnvironmentMemoryUtilizationAlarm",
      );

      const alarmProps =
        props.addExecutionEnvironmentMemoryUtilizationAlarm[disambiguator];
      // the suffix keeps the name apart from the Lambda Insights memory alarm
      const createdAlarm = this.usageAlarmFactory.addMemoryUsagePercentAlarm(
        /* eslint-disable @typescript-eslint/no-non-null-assertion */
        this.executionEnvironmentMemoryUtilizationMetric!,
        /* eslint-enable @typescript-eslint/no-non-null-assertion */
        alarmProps,
        UsageType.AVERAGE,
        disambiguator,
        "ExecutionEnvironment",
      );
      this.executionEnvironmentUtilizationAnnotations.push(
        createdAlarm.annotation,
      );
      this.addAlarm(createdAlarm);
    }

    props.useCreatedAlarms?.consume(this.createdAlarms());
  }

  private convertToLatencyThreshold(
    latencyProps: LatencyThreshold | LatencyTimeoutPercentageThreshold,
    lambdaFunction: IFunction,
  ): LatencyThreshold {
    if ("maxLatency" in latencyProps) {
      return latencyProps;
    }
    const { maxLatencyPercentageOfTimeout, ...rest } = latencyProps;
    const timeout = (lambdaFunction as Function).timeout ?? Duration.seconds(3);
    return {
      ...rest,
      maxLatency: Duration.millis(
        Math.floor(
          (timeout.toMilliseconds() * maxLatencyPercentageOfTimeout) / 100,
        ),
      ),
    };
  }

  summaryWidgets(): IWidget[] {
    return [
      this.createTitleWidget(),
      this.createTpsWidget(ThirdWidth, DefaultSummaryWidgetHeight),
      this.createLatencyWidget(ThirdWidth, DefaultSummaryWidgetHeight),
      this.createErrorRateWidget(ThirdWidth, DefaultSummaryWidgetHeight),
    ];
  }

  widgets(): IWidget[] {
    const widgets = [
      this.createTitleWidget(),
      new Row(
        this.createTpsWidget(QuarterWidth, DefaultGraphWidgetHeight),
        this.createLatencyWidget(QuarterWidth, DefaultGraphWidgetHeight),
        this.createErrorRateWidget(QuarterWidth, DefaultGraphWidgetHeight),
        this.createRateWidget(QuarterWidth, DefaultGraphWidgetHeight),
      ),
    ];

    let secondRowWidgetWidth: number;
    if (this.isIterator && this.isOffsetLag) {
      secondRowWidgetWidth = QuarterWidth;
    } else if (this.isIterator || this.isOffsetLag) {
      secondRowWidgetWidth = ThirdWidth;
    } else {
      secondRowWidgetWidth = HalfWidth;
    }
    const secondRow: Row = new Row(
      this.createInvocationWidget(
        secondRowWidgetWidth,
        DefaultGraphWidgetHeight,
      ),
      this.createErrorCountWidget(
        secondRowWidgetWidth,
        DefaultGraphWidgetHeight,
      ),
    );
    if (this.isIterator) {
      secondRow.addWidget(
        this.createIteratorAgeWidget(
          secondRowWidgetWidth,
          DefaultGraphWidgetHeight,
        ),
      );
    }
    if (this.isOffsetLag) {
      secondRow.addWidget(
        this.createOffsetLagWidget(
          secondRowWidgetWidth,
          DefaultGraphWidgetHeight,
        ),
      );
    }
    widgets.push(secondRow);

    if (this.hasExecutionEnvironmentMetrics) {
      widgets.push(
        new Row(
          this.createThrottleReasonsWidget(
            ThirdWidth,
            DefaultGraphWidgetHeight,
          ),
          this.createExecutionEnvironmentConcurrencyWidget(
            ThirdWidth,
            DefaultGraphWidgetHeight,
          ),
          this.createExecutionEnvironmentUtilizationWidget(
            ThirdWidth,
            DefaultGraphWidgetHeight,
          ),
        ),
      );
    } else if (this.isManagedInstances) {
      widgets.push(
        new Row(
          this.createThrottleReasonsWidget(FullWidth, DefaultGraphWidgetHeight),
        ),
      );
    }

    if (this.lambdaInsightsEnabled) {
      widgets.push(
        new Row(
          this.createLambdaInsightsCpuWidget(
            QuarterWidth,
            DefaultGraphWidgetHeight,
          ),
          this.createLambdaInsightsMemoryWidget(
            QuarterWidth,
            DefaultGraphWidgetHeight,
          ),
          this.createLambdaInsightsInitDurationWidget(
            QuarterWidth,
            DefaultGraphWidgetHeight,
          ),
          this.createLambdaInsightsFunctionCostWidget(
            QuarterWidth,
            DefaultGraphWidgetHeight,
          ),
        ),
      );
    }

    return widgets;
  }

  createTitleWidget() {
    return new MonitoringHeaderWidget({
      family: "Lambda Function",
      title: this.title,
      goToLinkUrl: this.functionUrl,
    });
  }

  createTpsWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "TPS",
      left: [this.tpsMetric],
      leftYAxis: RateAxisFromZero,
      leftAnnotations: this.tpsAnnotations,
    });
  }

  createLatencyWidget(width: number, height: number) {
    const left = Array.from(new Set(this.latencyTypesToRender))
      .sort()
      .map((type) => this.latencyMetrics[type]);

    return new GraphWidget({
      width,
      height,
      title: "Latency",
      left,
      leftYAxis: TimeAxisMillisFromZero,
      leftAnnotations: this.latencyAnnotations,
    });
  }

  createErrorCountWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Errors",
      left: [this.faultCountMetric],
      leftYAxis: CountAxisFromZero,
      leftAnnotations: this.errorCountAnnotations,
    });
  }

  createErrorRateWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Errors (rate)",
      left: [this.faultRateMetric],
      leftYAxis: RateAxisFromZero,
      leftAnnotations: this.errorRateAnnotations,
    });
  }

  createRateWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Rates",
      left: [
        this.throttlesRateMetric,
        this.provisionedConcurrencySpilloverInvocationsRateMetric,
      ],
      leftYAxis: RateAxisFromZero,
      leftAnnotations: this.invocationRateAnnotations,
    });
  }

  createInvocationWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Invocations",
      left: [
        this.invocationCountMetric,
        this.throttlesCountMetric,
        this.concurrentExecutionsCountMetric,
        this.provisionedConcurrencySpilloverInvocationsCountMetric,
      ],
      leftYAxis: CountAxisFromZero,
      leftAnnotations: this.invocationCountAnnotations,
    });
  }

  createIteratorAgeWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Iterator",
      left: [this.maxIteratorAgeMetric],
      leftYAxis: TimeAxisMillisFromZero,
      leftAnnotations: this.maxIteratorAgeAnnotations,
    });
  }

  createOffsetLagWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "OffsetLag",
      left: [this.maxOffsetLagMetric],
      leftYAxis: CountAxisFromZero,
      leftAnnotations: this.maxOffsetLagAnnotations,
    });
  }

  createThrottleReasonsWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Throttle Reasons",
      left: [
        /* eslint-disable @typescript-eslint/no-non-null-assertion */
        this.concurrencyThrottlesCountMetric!,
        this.cpuThrottlesCountMetric!,
        this.memoryThrottlesCountMetric!,
        this.diskThrottlesCountMetric!,
        /* eslint-enable @typescript-eslint/no-non-null-assertion */
      ],
      leftYAxis: CountAxisFromZero,
      leftAnnotations: this.throttleReasonAnnotations,
    });
  }

  createExecutionEnvironmentConcurrencyWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: `Execution Environment Concurrency (${LatestPublishedVersion})`,
      left: [
        /* eslint-disable @typescript-eslint/no-non-null-assertion */
        this.executionEnvironmentConcurrencyMetric!,
        this.executionEnvironmentConcurrencyLimitMetric!,
        /* eslint-enable @typescript-eslint/no-non-null-assertion */
      ],
      leftYAxis: CountAxisFromZero,
    });
  }

  createExecutionEnvironmentUtilizationWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: `Execution Environment Utilization (${LatestPublishedVersion})`,
      left: [
        /* eslint-disable @typescript-eslint/no-non-null-assertion */
        this.executionEnvironmentCpuUtilizationMetric!,
        this.executionEnvironmentMaxCpuUtilizationMetric!,
        this.executionEnvironmentMemoryUtilizationMetric!,
        this.executionEnvironmentMaxMemoryUtilizationMetric!,
        /* eslint-enable @typescript-eslint/no-non-null-assertion */
      ],
      leftYAxis: PercentageAxisFromZeroToHundred,
      leftAnnotations: this.executionEnvironmentUtilizationAnnotations,
    });
  }

  createLambdaInsightsCpuWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "CPU Total Time",
      left: [
        /* eslint-disable @typescript-eslint/no-non-null-assertion */
        this.enhancedMonitoringMaxCpuTotalTimeMetric!,
        this.enhancedMonitoringP90CpuTotalTimeMetric!,
        this.enhancedMonitoringAvgCpuTotalTimeMetric!,
        /* eslint-enable @typescript-eslint/no-non-null-assertion */
      ],
      leftYAxis: TimeAxisMillisFromZero,
      leftAnnotations: this.cpuTotalTimeAnnotations,
    });
  }

  createLambdaInsightsMemoryWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Memory Utilization",
      left: [
        /* eslint-disable @typescript-eslint/no-non-null-assertion */
        this.enhancedMonitoringMaxMemoryUtilizationMetric!,
        this.enhancedMonitoringP90MemoryUtilizationMetric!,
        this.enhancedMonitoringAvgMemoryUtilizationMetric!,
        /* eslint-enable @typescript-eslint/no-non-null-assertion */
      ],
      leftYAxis: PercentageAxisFromZeroToHundred,
      leftAnnotations: this.memoryUsageAnnotations,
    });
  }

  createLambdaInsightsInitDurationWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Init Duration",
      left: [
        /* eslint-disable @typescript-eslint/no-non-null-assertion */
        this.enhancedMonitoringMaxInitDurationMetric!,
        this.enhancedMonitoringP90InitDurationMetric!,
        this.enhancedMonitoringAvgInitDurationMetric!,
        /* eslint-enable @typescript-eslint/no-non-null-assertion */
      ],
      leftYAxis: TimeAxisMillisFromZero,
      leftAnnotations: this.initDurationAnnotations,
    });
  }

  createLambdaInsightsFunctionCostWidget(width: number, height: number) {
    return new GraphWidget({
      width,
      height,
      title: "Function Cost",
      /* eslint-disable @typescript-eslint/no-non-null-assertion */
      left: [this.enhancedMetricFunctionCostMetric!],
      /* eslint-enable @typescript-eslint/no-non-null-assertion */
      leftYAxis: MegabyteMillisecondAxisFromZero,
    });
  }

  private requireManagedInstances(propName: string) {
    if (!this.isManagedInstances) {
      throw new Error(
        `${propName} is not applicable if isManagedInstances is not true`,
      );
    }
  }

  private requireExecutionEnvironmentMetrics(propName: string) {
    this.requireManagedInstances(propName);
    if (!this.hasExecutionEnvironmentMetrics) {
      throw new Error(
        `${propName} needs the execution environment metrics of the ${LatestPublishedVersion} version: no capacity provider name could be read from the function when the monitoring was created, or publishToLatestPublished is false on it. Pass the lambda.Function that is attached to the capacity provider; a Version, an Alias or an imported function carries no capacity provider configuration that can be read.`,
      );
    }
  }

  private resolveFunctionName(lambdaFunction: IFunction): string | undefined {
    // try to take the name (if specified) instead of token
    return (lambdaFunction.node.defaultChild as CfnFunction)?.functionName;
  }
}
