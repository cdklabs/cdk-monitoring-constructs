import { Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { Vpc } from "aws-cdk-lib/aws-ec2";
import { DatabaseInstance, DatabaseInstanceEngine } from "aws-cdk-lib/aws-rds";

import { RdsInstanceMonitoring } from "../../../lib";
import { addMonitoringDashboardsToStack } from "../../utils/SnapshotUtil";
import { TestMonitoringScope } from "../TestMonitoringScope";

function createRdsInstance() {
  const stack = new Stack();
  const vpc = new Vpc(stack, "Vpc");
  const instance = new DatabaseInstance(stack, "DatabaseInstance", {
    instanceIdentifier: "my-rds-instance",
    engine: DatabaseInstanceEngine.MYSQL,
    vpc: vpc,
  });
  return { instance, stack };
}

test.each([createRdsInstance])("snapshot test: no alarms - %#", (factory) => {
  const { stack, instance } = factory();

  const scope = new TestMonitoringScope(stack, "Scope");
  const monitoring = new RdsInstanceMonitoring(scope, {
    alarmFriendlyName: "DummyRdsInstance",
    instance: instance,
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test.each([createRdsInstance])("snapshot test: all alarms - %#", (factory) => {
  const { stack, instance } = factory();

  const scope = new TestMonitoringScope(stack, "Scope");

  let numAlarmsCreated = 0;

  const monitoring = new RdsInstanceMonitoring(scope, {
    instance: instance,
    addFreeStorageSpaceAlarm: {
      Warning: {
        minCount: 20,
      },
    },
    addCpuUsageAlarm: {
      Warning: {
        maxUsagePercent: 70,
      },
    },
    addMinConnectionCountAlarm: {
      Warning: {
        minConnectionCount: 1,
      },
    },
    addMaxConnectionCountAlarm: {
      Warning: {
        maxConnectionCount: 100,
      },
    },
    useCreatedAlarms: {
      consume(alarms) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(4);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("freeable memory metric is labelled as freeable memory", () => {
  const { stack, instance } = createRdsInstance();

  const scope = new TestMonitoringScope(stack, "Scope");
  const monitoring = new RdsInstanceMonitoring(scope, { instance });

  expect(monitoring.freeableMemoryMetric).toMatchObject({
    metricName: "FreeableMemory",
    label: "FreeableMemory: Average",
  });
});

test("query duration widget contains each read and write metric once", () => {
  const { stack, instance } = createRdsInstance();

  const scope = new TestMonitoringScope(stack, "Scope");
  const monitoring = new RdsInstanceMonitoring(scope, { instance });

  for (const widgets of [monitoring.widgets(), monitoring.summaryWidgets()]) {
    const { properties } = stack
      .resolve(widgets.flatMap((widget) => widget.toJson()))
      .find((widget: any) => widget.properties.title === "Query Duration");
    const metricNames = properties.metrics.map(
      ([, metricName]: string[]) => metricName,
    );

    expect(metricNames).toStrictEqual([
      "ReadLatency",
      "ReadThroughput",
      "ReadIOPS",
      "WriteLatency",
      "WriteThroughput",
      "WriteIOPS",
    ]);
  }
});
