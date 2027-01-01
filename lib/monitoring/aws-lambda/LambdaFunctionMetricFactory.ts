import { IFunction } from "aws-cdk-lib/aws-lambda";

import {
  ManagedInstancesDimensions,
  resolveExecutionEnvironmentDimensions,
} from "./LambdaManagedInstances";
import {
  BaseMetricFactory,
  BaseMetricFactoryProps,
  LatencyType,
  MetricFactory,
  MetricStatistic,
  RateComputationMethod,
  getLatencyTypeLabel,
  getLatencyTypeStatistic,
} from "../../common";

const LambdaNamespace = "AWS/Lambda";

export interface LambdaFunctionMetricFactoryProps
  extends BaseMetricFactoryProps {
  readonly lambdaFunction: IFunction;
  /**
   * @default - true
   */
  readonly fillTpsWithZeroes?: boolean;
  /**
   * @default - average
   */
  readonly rateComputationMethod?: RateComputationMethod;
  /**
   * Generate dashboard charts for Lambda Insights metrics.
   *
   * To enable Lambda Insights on your Lambda function, see
   * https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Lambda-Insights-Getting-Started-clouddevelopmentkit.html
   *
   * @default - false
   */
  readonly lambdaInsightsEnabled?: boolean;
}

export class LambdaFunctionMetricFactory extends BaseMetricFactory {
  protected readonly lambdaFunction: IFunction;
  protected readonly fillTpsWithZeroes: boolean;
  protected readonly rateComputationMethod: RateComputationMethod;
  private executionEnvironmentDimensionsRead = false;
  private executionEnvironmentDimensionsValue?: ManagedInstancesDimensions;

  constructor(
    metricFactory: MetricFactory,
    props: LambdaFunctionMetricFactoryProps,
  ) {
    super(metricFactory, props);

    this.lambdaFunction = props.lambdaFunction;
    this.fillTpsWithZeroes = props.fillTpsWithZeroes ?? true;
    this.rateComputationMethod =
      props.rateComputationMethod ?? RateComputationMethod.AVERAGE;
  }

  /**
   * True when a capacity provider name can be read from the function's CfnFunction and publishToLatestPublished is not the literal false.
   * The function is read on first use, never when the metric factory is created.
   */
  get hasExecutionEnvironmentMetrics(): boolean {
    return this.executionEnvironmentDimensions !== undefined;
  }

  private get executionEnvironmentDimensions():
    | ManagedInstancesDimensions
    | undefined {
    if (!this.executionEnvironmentDimensionsRead) {
      this.executionEnvironmentDimensionsValue =
        resolveExecutionEnvironmentDimensions(this.lambdaFunction);
      this.executionEnvironmentDimensionsRead = true;
    }
    return this.executionEnvironmentDimensionsValue;
  }

  /**
   * @deprecated Use {@link metricInvocationRate} instead.
   */
  metricTps() {
    return this.metricInvocationRate(RateComputationMethod.PER_SECOND);
  }

  metricInvocationRate(rateComputationMethod?: RateComputationMethod) {
    return this.metricFactory.toRate(
      this.metricInvocationCount(),
      rateComputationMethod ?? this.rateComputationMethod,
      false,
      "requests",
      this.fillTpsWithZeroes,
    );
  }

  metricInvocationCount() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metricInvocations({
        label: "Invocations",
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricThrottlesCount() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metricThrottles({
        label: "Throttles",
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricThrottlesRate() {
    return this.metricFactory.toRate(
      this.metricThrottlesCount(),
      this.rateComputationMethod,
      false,
      "throttles",
    );
  }

  metricFaultCount() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metricErrors({
        label: "Faults",
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricFaultRate() {
    return this.metricFactory.toRate(
      this.metricFaultCount(),
      this.rateComputationMethod,
      false,
      "faults",
    );
  }

  metricLatencyInMillis(latencyType: LatencyType) {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metricDuration({
        statistic: getLatencyTypeStatistic(latencyType),
        label: getLatencyTypeLabel(latencyType),
        region: this.region,
        account: this.account,
      }),
    );
  }

  /**
   * @deprecated Use {@link metricLatencyInMillis} instead.
   */
  metricLatencyP99InMillis() {
    return this.metricLatencyInMillis(LatencyType.P99);
  }

  /**
   * @deprecated Use {@link metricLatencyInMillis} instead.
   */
  metricLatencyP90InMillis() {
    return this.metricLatencyInMillis(LatencyType.P90);
  }

  /**
   * @deprecated Use {@link metricLatencyInMillis} instead.
   */
  metricLatencyP50InMillis() {
    return this.metricLatencyInMillis(LatencyType.P50);
  }

  metricConcurrentExecutions() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("ConcurrentExecutions", {
        statistic: MetricStatistic.MAX,
        label: "Concurrent",
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricProvisionedConcurrencySpilloverInvocations() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("ProvisionedConcurrencySpilloverInvocations", {
        statistic: MetricStatistic.SUM,
        label: "Provisioned Concurrency Spillovers",
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricProvisionedConcurrencySpilloverRate() {
    return this.metricFactory.toRate(
      this.metricProvisionedConcurrencySpilloverInvocations(),
      this.rateComputationMethod,
      false,
      "pcsi",
    );
  }

  metricMaxIteratorAgeInMillis() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("IteratorAge", {
        statistic: MetricStatistic.MAX,
        label: "Iterator Age",
        region: this.region,
        account: this.account,
      }),
    );
  }

  metricMaxOffsetLagInNumberOfRecords() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("OffsetLag", {
        statistic: MetricStatistic.MAX,
        label: "Offset Lag",
        region: this.region,
        account: this.account,
      }),
    );
  }

  /**
   * Invocations throttled because the execution environment concurrency limit was reached. Emitted for functions on Managed Instances.
   */
  metricConcurrencyThrottlesCount() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("ConcurrencyThrottles", {
        statistic: MetricStatistic.SUM,
        label: "Concurrency Throttles",
        region: this.region,
        account: this.account,
      }),
    );
  }

  /**
   * Invocations throttled because the execution environments ran out of CPU. Emitted for functions on Managed Instances.
   */
  metricCpuThrottlesCount() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("CPUThrottles", {
        statistic: MetricStatistic.SUM,
        label: "CPU Throttles",
        region: this.region,
        account: this.account,
      }),
    );
  }

  /**
   * Invocations throttled because the execution environments ran out of memory. Emitted for functions on Managed Instances.
   */
  metricMemoryThrottlesCount() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("MemoryThrottles", {
        statistic: MetricStatistic.SUM,
        label: "Memory Throttles",
        region: this.region,
        account: this.account,
      }),
    );
  }

  /**
   * Invocations throttled because the execution environments ran out of disk. Emitted for functions on Managed Instances.
   */
  metricDiskThrottlesCount() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metric("DiskThrottles", {
        statistic: MetricStatistic.SUM,
        label: "Disk Throttles",
        region: this.region,
        account: this.account,
      }),
    );
  }

  /**
   * Maximum concurrency over a 1-minute sample period of the function's execution environments on Managed Instances.
   * Throws when no capacity provider name can be read from the function or publishToLatestPublished is false on it.
   */
  metricExecutionEnvironmentConcurrency() {
    return this.executionEnvironmentMetric(
      "ExecutionEnvironmentConcurrency",
      MetricStatistic.MAX,
      "Concurrency",
    );
  }

  /**
   * Maximum concurrency limit per execution environment, as Lambda reports it.
   * Throws when no capacity provider name can be read from the function or publishToLatestPublished is false on it.
   */
  metricExecutionEnvironmentConcurrencyLimit() {
    return this.executionEnvironmentMetric(
      "ExecutionEnvironmentConcurrencyLimit",
      MetricStatistic.MAX,
      "Concurrency Limit",
    );
  }

  /**
   * CPU utilization, in percent, of the execution environments on Managed Instances.
   * Throws when no capacity provider name can be read from the function or publishToLatestPublished is false on it.
   */
  metricExecutionEnvironmentCpuUtilization(
    statistic: MetricStatistic = MetricStatistic.AVERAGE,
  ) {
    return this.executionEnvironmentMetric(
      "ExecutionEnvironmentCPUUtilization",
      statistic,
      `CPU Utilization (${statistic})`,
    );
  }

  /**
   * Memory utilization, in percent, of the execution environments on Managed Instances.
   * Throws when no capacity provider name can be read from the function or publishToLatestPublished is false on it.
   */
  metricExecutionEnvironmentMemoryUtilization(
    statistic: MetricStatistic = MetricStatistic.AVERAGE,
  ) {
    return this.executionEnvironmentMetric(
      "ExecutionEnvironmentMemoryUtilization",
      statistic,
      `Memory Utilization (${statistic})`,
    );
  }

  private executionEnvironmentMetric(
    metricName: string,
    statistic: MetricStatistic,
    label: string,
  ) {
    if (!this.executionEnvironmentDimensions) {
      throw new Error(
        "Execution environment metrics need a capacity provider name that can be read from the function's CfnFunction, and publishToLatestPublished not set to false",
      );
    }
    return this.metricFactory.createMetric(
      metricName,
      statistic,
      label,
      { ...this.executionEnvironmentDimensions },
      undefined,
      LambdaNamespace,
      undefined,
      this.region,
      this.account,
    );
  }
}
