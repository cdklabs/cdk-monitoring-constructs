import { MetricOptions } from "aws-cdk-lib/aws-cloudwatch";
import { IFunction } from "aws-cdk-lib/aws-lambda";

import { lambdaFunctionMetricOptions } from "./LambdaFunctionMetricOptions";
import {
  BaseMetricFactory,
  BaseMetricFactoryProps,
  MetricFactory,
  MetricStatistic,
} from "../../common";

const LambdaInsightsNamespace = "LambdaInsights";

export interface LambdaFunctionEnhancedMetricFactoryProps
  extends BaseMetricFactoryProps {
  readonly lambdaFunction: IFunction;
}

export class LambdaFunctionEnhancedMetricFactory extends BaseMetricFactory {
  protected readonly lambdaFunction: IFunction;
  private readonly functionMetricOptions: MetricOptions;

  constructor(
    metricFactory: MetricFactory,
    props: LambdaFunctionEnhancedMetricFactoryProps,
  ) {
    super(metricFactory, props);

    this.lambdaFunction = props.lambdaFunction;
    this.functionMetricOptions = lambdaFunctionMetricOptions(
      props.lambdaFunction,
    );
  }

  enhancedMetricMaxCpuTotalTime() {
    return this.enhancedMetric(
      "cpu_total_time",
      MetricStatistic.MAX,
      "CPUTotalTime.Max",
    );
  }

  enhancedMetricP90CpuTotalTime() {
    return this.enhancedMetric(
      "cpu_total_time",
      MetricStatistic.P90,
      "CPUTotalTime.P90",
    );
  }

  enhancedMetricAvgCpuTotalTime() {
    return this.enhancedMetric(
      "cpu_total_time",
      MetricStatistic.AVERAGE,
      "CPUTotalTime.Avg",
    );
  }

  enhancedMetricMaxMemoryUtilization() {
    return this.enhancedMetric(
      "memory_utilization",
      MetricStatistic.MAX,
      "MemoryUtilization.Max",
    );
  }

  enhancedMetricP90MemoryUtilization() {
    return this.enhancedMetric(
      "memory_utilization",
      MetricStatistic.P90,
      "MemoryUtilization.P90",
    );
  }

  enhancedMetricAvgMemoryUtilization() {
    return this.enhancedMetric(
      "memory_utilization",
      MetricStatistic.AVERAGE,
      "MemoryUtilization.Avg",
    );
  }

  enhancedMetricMaxInitDuration() {
    return this.enhancedMetric(
      "init_duration",
      MetricStatistic.MAX,
      "InitDuration.Max",
    );
  }

  enhancedMetricP90InitDuration() {
    return this.enhancedMetric(
      "init_duration",
      MetricStatistic.P90,
      "InitDuration.P90",
    );
  }

  enhancedMetricAvgInitDuration() {
    return this.enhancedMetric(
      "init_duration",
      MetricStatistic.AVERAGE,
      "InitDuration.Avg",
    );
  }

  enhancedMetricInitDuration() {
    return this.enhancedMetric(
      "init_duration",
      MetricStatistic.SUM,
      "InitDuration.Sum",
    );
  }

  enhancedMetricMaxTotalMemory() {
    return this.enhancedMetric(
      "total_memory",
      MetricStatistic.MAX,
      "TotalMemory",
    );
  }

  private enhancedMetricFunctionDuration() {
    return this.metricFactory.adaptMetric(
      this.lambdaFunction.metricDuration({
        statistic: MetricStatistic.SUM,
        region: this.region,
        account: this.account,
        ...this.functionMetricOptions,
      }),
    );
  }

  enhancedMetricFunctionCost() {
    return this.metricFactory.createMetricMath(
      "(total_memory * duration) + (total_memory * init_duration)",
      {
        total_memory: this.enhancedMetricMaxTotalMemory(),
        duration: this.enhancedMetricFunctionDuration(),
        init_duration: this.enhancedMetricInitDuration(),
      },
      "Function Cost (avg: ${AVG}, max: ${MAX})",
    );
  }

  private enhancedMetric(
    metricName: string,
    statistic: MetricStatistic,
    label: string,
    color?: string,
  ) {
    const [functionName, functionVersion] =
      this.lambdaFunction.functionName.split(":");
    return this.metricFactory.createMetric(
      metricName,
      statistic,
      label,
      {
        function_name: functionName,
        version: functionVersion,
      },
      color,
      LambdaInsightsNamespace,
      undefined,
      this.region,
      this.account,
    );
  }
}
