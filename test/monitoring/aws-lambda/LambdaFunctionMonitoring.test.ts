import { App, Duration, Environment, Lazy, Stack } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import {
  Color,
  ComparisonOperator,
  MetricOptions,
} from "aws-cdk-lib/aws-cloudwatch";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import {
  Alias,
  CapacityProvider,
  CfnFunction,
  determineLatestNodeRuntime,
  Function,
  InlineCode,
  LayerVersion,
} from "aws-cdk-lib/aws-lambda";
import { Construct } from "constructs";

import {
  AlarmWithAnnotation,
  LambdaFunctionMetricFactory,
  LambdaFunctionMonitoring,
} from "../../../lib";
import { addMonitoringDashboardsToStack } from "../../utils/SnapshotUtil";
import { TestMonitoringScope } from "../TestMonitoringScope";

function capacityProviderConfig(capacityProviderArn: string) {
  return {
    lambdaManagedInstancesCapacityProviderConfig: { capacityProviderArn },
  };
}

function attachToCapacityProvider(lambdaFunction: Function) {
  (lambdaFunction.node.defaultChild as CfnFunction).capacityProviderConfig =
    capacityProviderConfig(
      "arn:aws:lambda:us-east-1:123456789012:capacity-provider:DummyCapacityProvider",
    );
}

function countCapacityProviderConfigReads(lambdaFunction: Function) {
  const cfnFunction = lambdaFunction.node.defaultChild as CfnFunction;
  const descriptor = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(cfnFunction),
    "capacityProviderConfig",
  )!;
  let reads = 0;
  Object.defineProperty(cfnFunction, "capacityProviderConfig", {
    configurable: true,
    get() {
      reads += 1;
      return descriptor.get!.call(cfnFunction);
    },
    set(value) {
      descriptor.set!.call(cfnFunction, value);
    },
  });
  return () => reads;
}

function createCapacityProvider(stack: Stack, capacityProviderName?: string) {
  return new CapacityProvider(stack, "CapacityProvider", {
    capacityProviderName,
    subnets: [
      ec2.Subnet.fromSubnetId(stack, "Subnet", "subnet-0123456789abcdef0"),
    ],
    securityGroups: [
      ec2.SecurityGroup.fromSecurityGroupId(
        stack,
        "Sg",
        "sg-0123456789abcdef0",
      ),
    ],
  });
}

function monitorFromAnotherStack(props: {
  functionEnv?: Environment;
  monitoringEnv?: Environment;
  isManagedInstances?: boolean;
}) {
  const app = new App();
  const functionStack = new Stack(app, "FunctionStack", {
    env: props.functionEnv,
  });
  const monitoringStack = new Stack(app, "MonitoringStack", {
    env: props.monitoringEnv,
  });

  const lambdaFunction = new Function(functionStack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(functionStack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  createCapacityProvider(functionStack).addFunction(lambdaFunction);

  const monitoring = new LambdaFunctionMonitoring(
    new TestMonitoringScope(monitoringStack, "Scope"),
    {
      lambdaFunction,
      humanReadableName: "Dummy Lambda for testing",
      alarmFriendlyName: "DummyLambda",
      isManagedInstances: props.isManagedInstances,
    },
  );
  addMonitoringDashboardsToStack(monitoringStack, monitoring);

  return monitoringStack;
}

function expectOnlyThrottleReasons(
  stack: Stack,
  monitoring: LambdaFunctionMonitoring,
) {
  const template = JSON.stringify(Template.fromStack(stack).toJSON());
  expect(template).toContain("Throttle Reasons");
  expect(template).not.toContain("Execution Environment");
  expect(
    monitoring.widgets().flatMap((widget) => widget.toJson()),
  ).toContainEqual(
    expect.objectContaining({
      width: 24,
      properties: expect.objectContaining({ title: "Throttle Reasons" }),
    }),
  );
}

test("snapshot test: default iterator and no alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
  });
  addMonitoringDashboardsToStack(stack, monitoring);

  // alternative: use reference
  new LambdaFunctionMonitoring(scope, {
    lambdaFunction: Function.fromFunctionAttributes(stack, "DummyFunctionRef", {
      functionArn:
        "arn:aws:lambda:us-west-2:123456789012:function:DummyFunctionRef",
    }),
  });

  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: non-iterator and no alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    isIterator: false,
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: all alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    isOffsetLag: true,
    addFaultRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addFaultCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addLatencyP50Alarm: {
      Warning: {
        maxLatency: Duration.millis(110),
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatency: Duration.millis(220),
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatency: Duration.millis(330),
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatency: Duration.seconds(60),
      },
    },
    addLowTpsAlarm: {
      Warning: {
        minTps: 0,
        datapointsToAlarm: 1,
        comparisonOperatorOverride:
          ComparisonOperator.LESS_THAN_OR_EQUAL_TO_THRESHOLD,
      },
    },
    addHighTpsAlarm: {
      Warning: {
        maxTps: 20,
        datapointsToAlarm: 1,
      },
    },
    addThrottlesRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addMinInvocationsCountAlarm: {
      Warning: {
        minCount: 5,
        datapointsToAlarm: 30,
      },
    },
    addConcurrentExecutionsCountAlarm: {
      Warning: {
        maxRunningTasks: 10,
      },
    },
    addProvisionedConcurrencySpilloverInvocationsCountAlarm: {
      Critical: {
        maxRunningTasks: 5,
      },
    },
    addMaxIteratorAgeAlarm: {
      Warning: {
        maxAgeInMillis: 1_000_000,
      },
    },
    addMaxOffsetLagAlarm: {
      Warning: {
        maxOffsetLag: 100,
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(15);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: all alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
    layers: [
      LayerVersion.fromLayerVersionArn(
        stack,
        "LambdaInsightsEnhancedMonitoring",
        `arn:aws:lambda:us-west-1:580247275435:layer:LambdaInsightsExtension:14`,
      ),
    ],
  });

  new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    lambdaInsightsEnabled: true,
  });

  const lambdaFunctionAlias = lambdaFunction.addAlias("live", {
    provisionedConcurrentExecutions: 1,
  });

  new LambdaFunctionMonitoring(scope, {
    lambdaFunction: lambdaFunctionAlias,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    lambdaInsightsEnabled: true,
  });

  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: all alarms, alarmPrefix on error dedupeString", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    lambdaInsightsEnabled: true,
    addFaultRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
        overrideAnnotationVisibility: false,
      },
    },
    addFaultCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
        overrideAnnotationColor: Color.BROWN,
        overrideAnnotationLabel: "Custom annotation label",
      },
    },
    addLatencyP50Alarm: {
      Warning: {
        maxLatency: Duration.millis(110),
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatency: Duration.millis(220),
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatency: Duration.millis(330),
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatency: Duration.seconds(60),
      },
    },
    addLowTpsAlarm: {
      Warning: {
        minTps: 0,
        datapointsToAlarm: 1,
        comparisonOperatorOverride:
          ComparisonOperator.LESS_THAN_OR_EQUAL_TO_THRESHOLD,
      },
    },
    addHighTpsAlarm: {
      Warning: {
        maxTps: 20,
        datapointsToAlarm: 1,
      },
    },
    addThrottlesRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addMinInvocationsCountAlarm: {
      Warning: {
        minCount: 5,
        datapointsToAlarm: 30,
      },
    },
    addConcurrentExecutionsCountAlarm: {
      Warning: {
        maxRunningTasks: 10,
      },
    },
    addProvisionedConcurrencySpilloverInvocationsCountAlarm: {
      Critical: {
        maxRunningTasks: 5,
      },
    },
    addMaxIteratorAgeAlarm: {
      Warning: {
        maxAgeInMillis: 1_000_000,
      },
    },
    addEnhancedMonitoringMaxCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringP90CpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringAvgCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringMaxMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringP90MemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringAvgMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringMaxInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(200),
      },
    },
    addEnhancedMonitoringP90InitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(150),
      },
    },
    addEnhancedMonitoringAvgInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(23);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: all alarms, alarmPrefix on latency dedupeString", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    lambdaInsightsEnabled: true,
    addFaultRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addFaultCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addLatencyP50Alarm: {
      Warning: {
        maxLatency: Duration.millis(110),
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatency: Duration.millis(220),
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatency: Duration.millis(330),
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatency: Duration.seconds(60),
      },
    },
    addLowTpsAlarm: {
      Warning: {
        minTps: 0,
        datapointsToAlarm: 1,
        comparisonOperatorOverride:
          ComparisonOperator.LESS_THAN_OR_EQUAL_TO_THRESHOLD,
      },
    },
    addHighTpsAlarm: {
      Warning: {
        maxTps: 20,
        datapointsToAlarm: 1,
      },
    },
    addThrottlesRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addMinInvocationsCountAlarm: {
      Warning: {
        minCount: 5,
        datapointsToAlarm: 30,
      },
    },
    addConcurrentExecutionsCountAlarm: {
      Warning: {
        maxRunningTasks: 10,
      },
    },
    addProvisionedConcurrencySpilloverInvocationsCountAlarm: {
      Critical: {
        maxRunningTasks: 5,
      },
    },
    addMaxIteratorAgeAlarm: {
      Warning: {
        maxAgeInMillis: 1_000_000,
      },
    },
    addEnhancedMonitoringMaxCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringP90CpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringAvgCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringMaxMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringP90MemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringAvgMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringMaxInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(200),
      },
    },
    addEnhancedMonitoringP90InitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(150),
      },
    },
    addEnhancedMonitoringAvgInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(23);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("throws error if attempting to create iterator age alarm if not an iterator", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  expect(
    () =>
      new LambdaFunctionMonitoring(scope, {
        lambdaFunction,
        humanReadableName: "Dummy Lambda for testing",
        alarmFriendlyName: "DummyLambda",
        isIterator: false,
        addMaxIteratorAgeAlarm: {
          Warning: {
            maxAgeInMillis: 1_000_000,
          },
        },
      }),
  ).toThrow(
    "addMaxIteratorAgeAlarm is not applicable if isIterator is not true",
  );
});

test("throws error if attempting to create offsetLag alarm if not an offsetLag Lambda", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  expect(
    () =>
      new LambdaFunctionMonitoring(scope, {
        lambdaFunction,
        humanReadableName: "Dummy Lambda for testing",
        alarmFriendlyName: "DummyLambda",
        addMaxOffsetLagAlarm: {
          Warning: {
            maxOffsetLag: 100,
          },
        },
      }),
  ).toThrow(
    "addMaxOffsetLagAlarm is not applicable if isOffsetLag is not true",
  );
});

test("doesn't create alarms for enhanced Lambda Insights metrics if not enabled", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  let numAlarmsCreated = 0;

  new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    lambdaInsightsEnabled: false,
    addEnhancedMonitoringMaxCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringP90CpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringAvgCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringMaxMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringP90MemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringAvgMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringMaxInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(200),
      },
    },
    addEnhancedMonitoringP90InitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(150),
      },
    },
    addEnhancedMonitoringAvgInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  expect(numAlarmsCreated).toStrictEqual(0);
});

test("snapshot test: latency alarms with percentage of timeout with default value", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = Function.fromFunctionArn(
    stack,
    "Function",
    "arn:aws:lambda:us-west-2:123456789012:function:DummyLambda",
  );

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    addLatencyP50Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 50,
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 90,
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 99,
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 80,
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(4);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: latency alarms with percentage of timeout with specific timeout", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
    timeout: Duration.seconds(100),
  });

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    addLatencyP50Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 50,
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 90,
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 99,
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 80,
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(4);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: trimmed mean latency alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = Function.fromFunctionArn(
    stack,
    "Function",
    "arn:aws:lambda:us-west-2:123456789012:function:DummyLambda",
  );

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    addLatencyTM90Alarm: {
      Warning: {
        maxLatency: Duration.millis(150),
        datapointsToAlarm: 3,
      },
    },
    addLatencyTM99Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 90,
        datapointsToAlarm: 22,
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(2);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: managed instances function, all alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  const capacityProvider = createCapacityProvider(
    stack,
    "DummyCapacityProvider",
  );
  capacityProvider.addFunction(lambdaFunction);

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    isOffsetLag: true,
    isManagedInstances: true,
    addFaultRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addFaultCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addLatencyP50Alarm: {
      Warning: {
        maxLatency: Duration.millis(110),
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatency: Duration.millis(220),
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatency: Duration.millis(330),
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatency: Duration.seconds(60),
      },
    },
    addLowTpsAlarm: {
      Warning: {
        minTps: 0,
        datapointsToAlarm: 1,
        comparisonOperatorOverride:
          ComparisonOperator.LESS_THAN_OR_EQUAL_TO_THRESHOLD,
      },
    },
    addHighTpsAlarm: {
      Warning: {
        maxTps: 20,
        datapointsToAlarm: 1,
      },
    },
    addThrottlesRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addMinInvocationsCountAlarm: {
      Warning: {
        minCount: 5,
        datapointsToAlarm: 30,
      },
    },
    addConcurrentExecutionsCountAlarm: {
      Warning: {
        maxRunningTasks: 10,
      },
    },
    addProvisionedConcurrencySpilloverInvocationsCountAlarm: {
      Critical: {
        maxRunningTasks: 5,
      },
    },
    addMaxIteratorAgeAlarm: {
      Warning: {
        maxAgeInMillis: 1_000_000,
      },
    },
    addMaxOffsetLagAlarm: {
      Warning: {
        maxOffsetLag: 100,
      },
    },
    addConcurrencyThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 5,
      },
    },
    addCpuThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 0,
      },
    },
    addMemoryThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 0,
      },
    },
    addDiskThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 0,
      },
    },
    addExecutionEnvironmentCpuUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 80,
      },
    },
    addExecutionEnvironmentMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 90,
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  const literalArnFunction = new Function(stack, "LiteralArnFunction", {
    functionName: "LiteralArnLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  attachToCapacityProvider(literalArnFunction);
  new LambdaFunctionMonitoring(scope, {
    lambdaFunction: literalArnFunction,
    alarmFriendlyName: "LiteralArnLambda",
    isManagedInstances: true,
    addExecutionEnvironmentCpuUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 80,
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(21);
  expect(monitoring.isManagedInstances).toBe(true);

  const template = Template.fromStack(stack);
  const functionRef = stack.resolve(lambdaFunction.functionName);
  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    AlarmName:
      "Test-DummyLambda-Average-CPU-Usage-ExecutionEnvironment-Warning",
    Metrics: [
      Match.objectLike({
        MetricStat: Match.objectLike({
          Metric: {
            Namespace: "AWS/Lambda",
            MetricName: "ExecutionEnvironmentCPUUtilization",
            Dimensions: [
              {
                Name: "CapacityProviderName",
                Value: {
                  "Fn::Select": [
                    6,
                    {
                      "Fn::Split": [
                        ":",
                        stack.resolve(capacityProvider.capacityProviderArn),
                      ],
                    },
                  ],
                },
              },
              { Name: "FunctionName", Value: functionRef },
              {
                Name: "Resource",
                Value: {
                  "Fn::Join": ["", [functionRef, ":$LATEST.PUBLISHED"]],
                },
              },
            ],
          },
          Stat: "Average",
        }),
      }),
    ],
  });
  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    AlarmName:
      "Test-LiteralArnLambda-Average-CPU-Usage-ExecutionEnvironment-Warning",
    Metrics: [
      Match.objectLike({
        MetricStat: Match.objectLike({
          Metric: Match.objectLike({
            Dimensions: Match.arrayWith([
              { Name: "CapacityProviderName", Value: "DummyCapacityProvider" },
            ]),
          }),
        }),
      }),
    ],
  });
  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    AlarmName:
      "Test-DummyLambda-Average-Memory-Usage-ExecutionEnvironment-Warning",
    Metrics: [
      Match.objectLike({
        MetricStat: Match.objectLike({
          Metric: Match.objectLike({
            MetricName: "ExecutionEnvironmentMemoryUtilization",
          }),
          Stat: "Average",
        }),
      }),
    ],
  });
  for (const metricName of [
    "ConcurrencyThrottles",
    "CPUThrottles",
    "MemoryThrottles",
    "DiskThrottles",
  ]) {
    template.hasResourceProperties("AWS::CloudWatch::Alarm", {
      AlarmName: `Test-DummyLambda-${metricName}-Count-Warning`,
      Metrics: [
        Match.objectLike({
          MetricStat: Match.objectLike({
            Metric: Match.objectLike({ MetricName: metricName }),
          }),
        }),
      ],
    });
  }
  expect(template).toMatchSnapshot();
});

test("default off: an attached function renders as before", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  attachToCapacityProvider(lambdaFunction);

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  const template = JSON.stringify(Template.fromStack(stack).toJSON());
  expect(monitoring.isManagedInstances).toBe(false);
  expect(monitoring.hasExecutionEnvironmentMetrics).toBe(false);
  expect(monitoring.concurrencyThrottlesCountMetric).toBeUndefined();
  expect(monitoring.cpuThrottlesCountMetric).toBeUndefined();
  expect(monitoring.memoryThrottlesCountMetric).toBeUndefined();
  expect(monitoring.diskThrottlesCountMetric).toBeUndefined();
  expect(template).not.toContain("Throttle Reasons");
  expect(template).not.toContain("ExecutionEnvironment");
  expect(template).toContain("ConcurrentExecutions");
});

test("default off: a Function subclass whose metric() rejects unknown names constructs", () => {
  class Strict extends Function {
    public metric(name: string, props?: MetricOptions) {
      if (/^(Concurrency|CPU|Memory|Disk)Throttles$/.test(name)) {
        throw new Error(`unknown metric ${name}`);
      }
      return super.metric(name, props);
    }
  }

  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Strict(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  attachToCapacityProvider(lambdaFunction);

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
  });

  expect(monitoring.isManagedInstances).toBe(false);
});

test("default off: the function is asked for the same metrics as before and its capacity provider configuration is not read", () => {
  const calls: string[] = [];
  class Recording extends Function {
    public metric(name: string, props?: MetricOptions) {
      calls.push(name);
      return super.metric(name, props);
    }
  }

  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Recording(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  attachToCapacityProvider(lambdaFunction);
  const reads = countCapacityProviderConfigReads(lambdaFunction);

  new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
  });

  expect(reads()).toBe(0);
  // the metric() calls LambdaFunctionMonitoring makes on upstream/main
  expect(calls).toEqual([
    "Invocations",
    ...Array(21).fill("Duration"),
    "Errors",
    "Errors",
    "Invocations",
    "Throttles",
    "Throttles",
    "ConcurrentExecutions",
    "ProvisionedConcurrencySpilloverInvocations",
    "ProvisionedConcurrencySpilloverInvocations",
    "IteratorAge",
    "OffsetLag",
  ]);
});

test.each([
  ["addCpuThrottlesCountAlarm", { maxErrorCount: 0 }],
  ["addExecutionEnvironmentCpuUtilizationAlarm", { maxUsagePercent: 80 }],
  ["addExecutionEnvironmentMemoryUtilizationAlarm", { maxUsagePercent: 80 }],
])(
  "throws error if attempting to create a managed instances alarm if the function is not on managed instances: %s",
  (alarmPropName, threshold) => {
    const stack = new Stack();

    const scope = new TestMonitoringScope(stack, "Scope");

    const lambdaFunction = new Function(stack, "Function", {
      functionName: "DummyLambda",
      runtime: determineLatestNodeRuntime(stack),
      code: InlineCode.fromInline("{}"),
      handler: "Dummy::handler",
    });

    expect(
      () =>
        new LambdaFunctionMonitoring(scope, {
          lambdaFunction,
          humanReadableName: "Dummy Lambda for testing",
          alarmFriendlyName: "DummyLambda",
          [alarmPropName]: { Warning: threshold },
        }),
    ).toThrow(
      `${alarmPropName} is not applicable if isManagedInstances is not true`,
    );
  },
);

test("isManagedInstances true on a function without a capacity provider shows only the throttle reasons", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  const props = {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    isManagedInstances: true,
  };

  const monitoring = new LambdaFunctionMonitoring(scope, {
    ...props,
    addCpuThrottlesCountAlarm: { Warning: { maxErrorCount: 0 } },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(monitoring.isManagedInstances).toBe(true);
  expect(monitoring.hasExecutionEnvironmentMetrics).toBe(false);
  expectOnlyThrottleReasons(stack, monitoring);
  Template.fromStack(stack).hasResourceProperties("AWS::CloudWatch::Alarm", {
    AlarmName: "Test-DummyLambda-CPUThrottles-Count-Warning",
  });

  expect(
    () =>
      new LambdaFunctionMonitoring(scope, {
        ...props,
        addExecutionEnvironmentCpuUtilizationAlarm: {
          Warning: { maxUsagePercent: 80 },
        },
      }),
  ).toThrow("publishToLatestPublished");
});

test("publishToLatestPublished false shows only the throttle reasons", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  new CapacityProvider(stack, "CapacityProvider", {
    subnets: [
      ec2.Subnet.fromSubnetId(stack, "Subnet", "subnet-0123456789abcdef0"),
    ],
    securityGroups: [
      ec2.SecurityGroup.fromSecurityGroupId(
        stack,
        "Sg",
        "sg-0123456789abcdef0",
      ),
    ],
  }).addFunction(lambdaFunction, { publishToLatestPublished: false });
  const props = {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    isManagedInstances: true,
  };

  const monitoring = new LambdaFunctionMonitoring(scope, props);

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(monitoring.isManagedInstances).toBe(true);
  expectOnlyThrottleReasons(stack, monitoring);

  expect(
    () =>
      new LambdaFunctionMonitoring(scope, {
        ...props,
        addExecutionEnvironmentMemoryUtilizationAlarm: {
          Warning: { maxUsagePercent: 80 },
        },
      }),
  ).toThrow("publishToLatestPublished");
});

test.each([
  ["a string that is not an ARN", capacityProviderConfig("not-an-arn")],
  [
    "an ARN without a name",
    capacityProviderConfig(
      "arn:aws:lambda:us-east-1:123456789012:capacity-provider",
    ),
  ],
  ["a token", Lazy.any({ produce: () => undefined })],
  [
    "a token with a throwing getter",
    Object.defineProperty(
      Lazy.any({ produce: () => undefined }),
      "lambdaManagedInstancesCapacityProviderConfig",
      {
        get() {
          throw new Error("unreadable");
        },
      },
    ),
  ],
])(
  "isManagedInstances true renders only the throttle reasons if the capacity provider cannot be read: %s",
  (_, config) => {
    const stack = new Stack();

    const scope = new TestMonitoringScope(stack, "Scope");

    const lambdaFunction = new Function(stack, "Function", {
      functionName: "DummyLambda",
      runtime: determineLatestNodeRuntime(stack),
      code: InlineCode.fromInline("{}"),
      handler: "Dummy::handler",
    });
    (lambdaFunction.node.defaultChild as CfnFunction).capacityProviderConfig =
      config;

    const monitoring = new LambdaFunctionMonitoring(scope, {
      lambdaFunction,
      humanReadableName: "Dummy Lambda for testing",
      alarmFriendlyName: "DummyLambda",
      isManagedInstances: true,
    });

    addMonitoringDashboardsToStack(stack, monitoring);
    expect(monitoring.isManagedInstances).toBe(true);
    expect(monitoring.hasExecutionEnvironmentMetrics).toBe(false);
    expectOnlyThrottleReasons(stack, monitoring);
  },
);

test("isManagedInstances true across environments is the user's opt-in", () => {
  const monitoringStack = monitorFromAnotherStack({
    functionEnv: { account: "111111111111", region: "us-east-1" },
    monitoringEnv: { account: "222222222222", region: "us-east-1" },
    isManagedInstances: true,
  });

  expect(() => Template.fromStack(monitoringStack)).toThrow(
    "cross-environment",
  );
});

test("a token publishToLatestPublished counts as published", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  attachToCapacityProvider(lambdaFunction);
  (lambdaFunction.node.defaultChild as CfnFunction).publishToLatestPublished =
    Lazy.any({ produce: () => true });

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    isManagedInstances: true,
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(monitoring.hasExecutionEnvironmentMetrics).toBe(true);
  expect(JSON.stringify(Template.fromStack(stack).toJSON())).toContain(
    "Execution Environment Utilization",
  );
});

test("execution environment metrics throw for a function without a capacity provider", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  const metricFactory = new LambdaFunctionMetricFactory(
    scope.createMetricFactory(),
    { lambdaFunction },
  );

  expect(() => metricFactory.metricExecutionEnvironmentConcurrency()).toThrow(
    "publishToLatestPublished",
  );
});

test("a function whose default child is ambiguous is not detected and does not throw", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  // next to the "Resource" child, this makes node.defaultChild throw
  new Construct(lambdaFunction, "Default");

  // LambdaFunctionMonitoring itself throws for this construct when it resolves the function name
  const metricFactory = new LambdaFunctionMetricFactory(
    scope.createMetricFactory(),
    { lambdaFunction },
  );

  expect(metricFactory.hasExecutionEnvironmentMetrics).toBe(false);
});

test.each([
  ["a Version", (lambdaFunction: Function) => lambdaFunction.currentVersion],
  [
    "a constructed Alias",
    (lambdaFunction: Function) =>
      new Alias(lambdaFunction.stack, "Alias", {
        aliasName: "live",
        version: lambdaFunction.currentVersion,
      }),
  ],
])(
  "a utilization alarm prop on %s of an attached function throws and names the input that works",
  (_, pick) => {
    const stack = new Stack();

    const scope = new TestMonitoringScope(stack, "Scope");

    const lambdaFunction = new Function(stack, "Function", {
      functionName: "DummyLambda",
      runtime: determineLatestNodeRuntime(stack),
      code: InlineCode.fromInline("{}"),
      handler: "Dummy::handler",
    });
    attachToCapacityProvider(lambdaFunction);

    expect(
      () =>
        new LambdaFunctionMonitoring(scope, {
          lambdaFunction: pick(lambdaFunction),
          humanReadableName: "Dummy Lambda for testing",
          alarmFriendlyName: "DummyLambda",
          isManagedInstances: true,
          addExecutionEnvironmentCpuUtilizationAlarm: {
            Warning: { maxUsagePercent: 80 },
          },
        }),
    ).toThrow(
      "addExecutionEnvironmentCpuUtilizationAlarm needs the execution environment metrics of the $LATEST.PUBLISHED version: no capacity provider name could be read from the function when the monitoring was created, or publishToLatestPublished is false on it. Pass the lambda.Function that is attached to the capacity provider; a Version, an Alias or an imported function carries no capacity provider configuration that can be read.",
    );
  },
);

test("an error from outside the capacity provider configuration read is not swallowed", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  attachToCapacityProvider(lambdaFunction);
  Object.defineProperty(lambdaFunction, "functionName", {
    configurable: true,
    get() {
      throw new Error("functionName threw");
    },
  });

  const metricFactory = new LambdaFunctionMetricFactory(
    scope.createMetricFactory(),
    { lambdaFunction },
  );

  expect(() => metricFactory.hasExecutionEnvironmentMetrics).toThrow(
    "functionName threw",
  );
});

test("the factory reads the function only on first use", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
  attachToCapacityProvider(lambdaFunction);
  const reads = countCapacityProviderConfigReads(lambdaFunction);

  const metricFactory = new LambdaFunctionMetricFactory(
    scope.createMetricFactory(),
    { lambdaFunction },
  );
  expect(reads()).toBe(0);

  expect(metricFactory.hasExecutionEnvironmentMetrics).toBe(true);
  expect(reads()).toBe(1);

  expect(metricFactory.hasExecutionEnvironmentMetrics).toBe(true);
  expect(reads()).toBe(1);
});
